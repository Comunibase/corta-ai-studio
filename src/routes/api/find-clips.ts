import { createFileRoute } from "@tanstack/react-router";

import { authenticateSupabaseRequest } from "@/lib/supabase-auth.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { readLimitedBody } from "@/lib/limited-body.server";
import {
  buildFindClipsInstructions,
  buildFindClipsPrompt,
  findClipsInputSchema,
  findClipsOutputSchema,
} from "@/lib/clips.functions";
import { normalizeClips } from "@/lib/clips";

const MAX_REQUEST_BYTES = 6 * 1024 * 1024;

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/find-clips")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let stage = "origin-check";
        try {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ ok: false, message: "Origem da solicitação não permitida." }, 403);
        }

        stage = "authentication";
        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          return jsonResponse({ ok: false, message: "A sessão privada expirou. Libere novamente o acesso de testes." }, 401, auth.setCookies);
        }

        const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (contentType !== "application/json") {
          return jsonResponse({ ok: false, message: "Formato de solicitação inválido." }, 415, auth.setCookies);
        }

        let raw: unknown;
        stage = "reading-request-body";
        try {
          const body = await readLimitedBody(
            request.body,
            MAX_REQUEST_BYTES,
            AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
          );
          raw = JSON.parse(await body.text()) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof RangeError) {
            return jsonResponse({ ok: false, message: "A transcrição excede o limite permitido para seleção." }, 413, auth.setCookies);
          }
          return jsonResponse({ ok: false, message: "Não foi possível ler os dados da transcrição." }, 400, auth.setCookies);
        }

        stage = "validating-selection-input";
        const parsed = findClipsInputSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse({ ok: false, message: "A transcrição ou as configurações de corte são inválidas." }, 400, auth.setCookies);
        }

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return jsonResponse({ ok: false, message: "IA não configurada no servidor." }, 503, auth.setCookies);
        }

        stage = "calling-ai-gateway";
        const { createResponsesProvider, CHAT_MODEL, describeAiError } = await import("@/lib/ai-gateway.server");
        try {
          const { streamText, Output } = await import("ai");
          const data = parsed.data;
          const provider = createResponsesProvider(apiKey);
          const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);
          const multimodalContent = [
            { type: "text" as const, text: buildFindClipsPrompt(data) },
            ...(data.visualEvidence ?? []).flatMap((frame) => [
              { type: "text" as const, text: `Quadro do vídeo no tempo ${frame.time.toFixed(1)} segundos. Analise posição das pessoas, rostos, número de participantes, orientação e composição visual.` },
              { type: "image" as const, image: frame.imageData },
            ]),
          ];
          const result = streamText({
            model: provider.responses(CHAT_MODEL),
            abortSignal: signal,
            instructions: `${buildFindClipsInstructions(data)}
EVIDÊNCIA VISUAL: use os quadros anexados, distribuídos pela linha do tempo, para identificar pessoas, rostos, quantidade de participantes, mudanças de cena e contexto visual. Não invente ações que os quadros não comprovem. Associe cada quadro ao seu timestamp. Para cada corte, gere cropKeyframes com o timestamp absoluto e a posição horizontal do assunto principal (0–100) nos quadros que caem dentro daquele corte; gere keyframes adicionais apenas quando os quadros comprovarem deslocamento do assunto. A posição deve manter o rosto/corpo principal dentro do recorte vertical 9:16, sem cortar cabeça. Se houver duas pessoas em diálogo, prefira uma posição que preserve ambas ou não gere keyframes quando não for possível enquadrar com segurança.`,
            messages: [{ role: "user", content: multimodalContent }],
            output: Output.object({ schema: findClipsOutputSchema }),
            maxOutputTokens: 6_500,
            maxRetries: 0,
            providerOptions: {
              openai: {
                forceReasoning: true,
                reasoningEffort: "low",
                reasoningSummary: "auto",
                store: false,
                include: ["reasoning.encrypted_content"],
              },
            },
          });
          const output = await result.output;
          const clips = normalizeClips(output.clips, data.duration)
            .filter((clip) => clip.end - clip.start >= data.minClipSeconds && clip.end - clip.start <= data.maxClipSeconds)
            .slice(0, data.maxClips);
          if (!clips.length) {
            return jsonResponse({ ok: false, message: "Não encontrei bons trechos neste vídeo." }, 422, auth.setCookies);
          }
          return jsonResponse({ ok: true, clips }, 200, auth.setCookies);
        } catch (error) {
          if (request.signal.aborted || (error as Error)?.name === "AbortError") {
            return new Response(null, { status: 499 });
          }
          const { status, message } = describeAiError(error);
          const safeStatus = [402, 403, 429, 502, 503, 504].includes(status) ? status : 502;
          const errorRecord = error && typeof error === "object"
            ? error as { name?: unknown; message?: unknown; statusCode?: unknown; status?: unknown; responseBody?: unknown }
            : {};
          let detail = typeof errorRecord.message === "string" ? errorRecord.message : "Unknown AI gateway failure";
          if (typeof errorRecord.responseBody === "string") {
            try {
              const body = JSON.parse(errorRecord.responseBody) as { error?: { message?: unknown }; message?: unknown };
              const providerDetail = body?.error?.message ?? body?.message;
              if (typeof providerDetail === "string" && providerDetail.trim()) detail = providerDetail;
            } catch {
              // Keep the SDK message when the gateway body is not JSON.
            }
          }
          const safeDetail = detail
            .replace(/Bearer\s+[^\s]+/gi, "Bearer [redacted]")
            .replace(/(api[_-]?key|token|secret|password)[=: ]+[^\s,;]+/gi, "$1=[redacted]")
            .slice(0, 240);
          console.error("find-clips route failed", {
            name: typeof errorRecord.name === "string" ? errorRecord.name : "UnknownError",
            status: errorRecord.statusCode ?? errorRecord.status ?? status,
            detail: safeDetail,
          });
          return jsonResponse({
            ok: false,
            message,
            diagnostic: {
              stage: "calling-ai-gateway",
              errorType: typeof errorRecord.name === "string" ? errorRecord.name : "UnknownError",
              status: errorRecord.statusCode ?? errorRecord.status ?? status,
              detail: safeDetail,
            },
          }, safeStatus, auth.setCookies);
        }
        } catch (error) {
          console.error("find-clips unexpected route failure", {
            stage,
            name: error instanceof Error ? error.name : "UnknownError",
            message: error instanceof Error ? error.message.slice(0, 300) : "Unknown failure",
          });
          const rawMessage = error instanceof Error ? error.message : "Unknown failure";
          const safeMessage = rawMessage
            .replace(/Bearer\\s+[^\\s]+/gi, "Bearer [redacted]")
            .replace(/(api[_-]?key|token|secret|password)[=: ]+[^\\s,;]+/gi, "$1=[redacted]")
            .slice(0, 240);
          return jsonResponse({
            ok: false,
            message: "Erro interno durante a seleção.",
            diagnostic: {
              stage,
              errorType: error instanceof Error ? error.name : "UnknownError",
              detail: safeMessage || "No additional error detail",
            },
          }, 500);
        }
      },
    },
  },
});
