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
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ ok: false, message: "Origem da solicitação não permitida." }, 403);
        }

        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          return jsonResponse({ ok: false, message: "A sessão privada expirou. Libere novamente o acesso de testes." }, 401, auth.setCookies);
        }

        const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (contentType !== "application/json") {
          return jsonResponse({ ok: false, message: "Formato de solicitação inválido." }, 415, auth.setCookies);
        }

        let raw: unknown;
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

        const parsed = findClipsInputSchema.safeParse(raw);
        if (!parsed.success) {
          return jsonResponse({ ok: false, message: "A transcrição ou as configurações de corte são inválidas." }, 400, auth.setCookies);
        }

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return jsonResponse({ ok: false, message: "IA não configurada no servidor." }, 503, auth.setCookies);
        }

        try {
          const { streamText, Output } = await import("ai");
          const { createResponsesProvider, CHAT_MODEL, describeAiError } = await import("@/lib/ai-gateway.server");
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
EVIDÊNCIA VISUAL: use os quadros anexados, distribuídos pela linha do tempo, para identificar pessoas, rostos, quantidade de participantes, mudanças de cena e contexto visual. Não invente ações que os quadros não comprovem. Associe cada quadro ao seu timestamp.`,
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
          console.error("find-clips route failed", {
            name: error instanceof Error ? error.name : "UnknownError",
            message: error instanceof Error ? error.message.slice(0, 240) : "Unknown failure",
          });
          return jsonResponse({ ok: false, message }, safeStatus, auth.setCookies);
        }
      },
    },
  },
});
