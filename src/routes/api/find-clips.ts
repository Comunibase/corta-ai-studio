import { createFileRoute } from "@tanstack/react-router";

import { hasValidPrivateTestSession } from "@/lib/private-test-session.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { readLimitedBody } from "@/lib/limited-body.server";
import {
  buildFindClipsInstructions,
  buildFindClipsPrompt,
  findClipsInputSchema,
  findClipsOutputSchema,
} from "@/lib/clips.functions";
import { normalizeClips, selectClipsAcrossTimeline } from "@/lib/clips";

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
        if (!await hasValidPrivateTestSession(request)) {
          return jsonResponse({ ok: false, message: "Libere o acesso privado de testes antes de selecionar cortes." }, 401);
        }

        const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (contentType !== "application/json") {
          return jsonResponse({ ok: false, message: "Formato de solicitação inválido." }, 415);
        }

        let raw: unknown;
        stage = "reading-request-body";
        try {
          const body = await readLimitedBody(
            request.body,
            MAX_REQUEST_BYTES,
            AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
          );
          raw = JSON.parse(new TextDecoder().decode(body)) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof RangeError) {
            return jsonResponse({ ok: false, message: "A transcrição excede o limite permitido para seleção." }, 413);
          }
          return jsonResponse({ ok: false, message: "Não foi possível ler os dados da transcrição." }, 400);
        }

        stage = "validating-selection-input";
        const parsed = findClipsInputSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse({ ok: false, message: "A transcrição ou as configurações de corte são inválidas." }, 400);
        }

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return jsonResponse({ ok: false, message: "IA não configurada no servidor." }, 503);
        }

        stage = "calling-ai-gateway";
        const { createResponsesProvider, CHAT_MODEL, describeAiError } = await import("@/lib/ai-gateway.server");
        try {
          const { generateText, Output } = await import("ai");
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
          const result = await generateText({
            model: provider.responses(CHAT_MODEL),
            abortSignal: signal,
            instructions: `${buildFindClipsInstructions(data)}
EVIDÊNCIA VISUAL: use os quadros anexados, distribuídos pela linha do tempo, para identificar pessoas, rostos, quantidade de participantes, mudanças de cena e contexto visual. Não invente ações que os quadros não comprovem. Associe cada quadro ao seu timestamp. Para cada corte, gere cropKeyframes com o timestamp absoluto e a posição horizontal do assunto principal (0–100) nos quadros que caem dentro daquele corte; gere keyframes adicionais apenas quando os quadros comprovarem deslocamento do assunto. A posição deve manter o rosto/corpo principal dentro do recorte vertical 9:16, sem cortar cabeça. Se houver duas pessoas em diálogo, prefira uma posição que preserve ambas ou não gere keyframes quando não for possível enquadrar com segurança.`,
            messages: [{ role: "user", content: multimodalContent }],
            output: Output.object({ schema: findClipsOutputSchema }),
            maxOutputTokens: 6_500,
            maxRetries: 0,
            providerOptions: { openai: { store: false } },
          });
          const output = await result.output;
          const clips = normalizeClips(output.clips, data.duration)
            .filter((clip) => clip.end - clip.start >= data.minClipSeconds && clip.end - clip.start <= data.maxClipSeconds);
          const distributedClips = selectClipsAcrossTimeline(clips, data.maxClips, data.duration);
          if (!distributedClips.length) {
            return jsonResponse({ ok: false, message: "Não encontrei bons trechos neste vídeo." }, 422);
          }
          return jsonResponse({ ok: true, clips: distributedClips }, 200);
        } catch (error) {
          if (request.signal.aborted || (error as Error)?.name === "AbortError") {
            return new Response(null, { status: 499 });
          }
          const { status } = describeAiError(error);
          const safeStatus = [402, 403, 429, 502, 503, 504].includes(status) ? status : 502;
          const errorRecord = error && typeof error === "object"
            ? error as { name?: unknown; statusCode?: unknown; status?: unknown }
            : {};
          const errorType = typeof errorRecord.name === "string" ? errorRecord.name.slice(0, 80) : "UnknownError";
          const upstreamStatus = errorRecord.statusCode ?? errorRecord.status ?? status;
          // Never return or log provider messages, response bodies, headers, or credentials.
          console.error("find-clips provider failure", {
            name: errorType,
            status: typeof upstreamStatus === "number" ? upstreamStatus : safeStatus,
          });
          return jsonResponse({
            ok: false,
            message: "Falha ao selecionar os cortes. Tente novamente.",
            diagnostic: {
              stage: "calling-ai-gateway",
              errorType,
              status: typeof upstreamStatus === "number" ? upstreamStatus : safeStatus,
            },
          }, safeStatus);
        }
        } catch (error) {
          const errorType = error instanceof Error ? error.name.slice(0, 80) : "UnknownError";
          console.error("find-clips unexpected route failure", { stage, errorType });
          return jsonResponse({
            ok: false,
            message: "Erro interno durante a seleção.",
            diagnostic: { stage, errorType },
          }, 500);
        }
      },
    },
  },
});
