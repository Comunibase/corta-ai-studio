import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { hasValidPrivateTestSession } from "@/lib/private-test-session.server";
import { analyzeYouTubeWithGeminiPilot, GeminiProviderError } from "@/lib/gemini-youtube.server";

const MAX_REQUEST_BYTES = 8_192;

function jsonResponse(
  body: unknown,
  status: number,
  cookies: string[] = [],
) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/youtube-analysis")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }

        if (!await hasValidPrivateTestSession(request)) {
          return jsonResponse({ error: "Libere o acesso privado de testes antes de analisar vídeos do YouTube." }, 401);
        }

        const contentLength = request.headers.get("content-length");
        const declared = contentLength === null ? 0 : Number(contentLength);
        if (contentLength !== null && (!/^\d+$/.test(contentLength) || !Number.isSafeInteger(declared))) {
          return jsonResponse({ error: "Tamanho da solicitação inválido." }, 400);
        }
        if (declared > MAX_REQUEST_BYTES) {
          return jsonResponse({ error: "Solicitação muito grande." }, 413);
        }

        const bodySignal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        let input: {
          url?: unknown;
          duration?: unknown;
          goal?: unknown;
          minClipSeconds?: unknown;
          maxClipSeconds?: unknown;
          maxClips?: unknown;
          selectionMode?: unknown;
          consent?: { acceptedFreeTierDataUse?: unknown; videoVisibility?: unknown };
        };
        try {
          const body = await readLimitedBody(request.body, MAX_REQUEST_BYTES, bodySignal);
          input = JSON.parse(new TextDecoder().decode(body)) as typeof input;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (bodySignal.aborted) return jsonResponse({ error: "O envio excedeu o tempo limite. Tente novamente." }, 504);
          if (error instanceof RangeError) {
            return jsonResponse({ error: "Solicitação muito grande." }, 413);
          }
          return jsonResponse({ error: "Dados da análise inválidos." }, 400);
        }

        if (!input || typeof input !== "object" || Array.isArray(input) ||
            typeof input.url !== "string" ||
            (input.duration !== undefined &&
              (typeof input.duration !== "number" || !Number.isFinite(input.duration))) ||
            (input.goal !== undefined &&
              (typeof input.goal !== "string" || input.goal.length > 300)) ||
            (input.minClipSeconds !== undefined && (typeof input.minClipSeconds !== "number" || !Number.isInteger(input.minClipSeconds))) ||
            (input.maxClipSeconds !== undefined && (typeof input.maxClipSeconds !== "number" || !Number.isInteger(input.maxClipSeconds))) ||
            (input.maxClips !== undefined && (typeof input.maxClips !== "number" || !Number.isInteger(input.maxClips))) ||
            (input.selectionMode !== undefined && !["best-moments", "sequential", "hybrid"].includes(String(input.selectionMode))) ||
            input.consent?.acceptedFreeTierDataUse !== true ||
            input.consent.videoVisibility !== "public") {
          return jsonResponse({
            error: "Informe um link válido, confirme que o vídeo é público e autorize o uso do nível gratuito.",
          }, 400);
        }

        const apiKey = process.env["GEMINI_API_KEY"];
        if (!apiKey) {
          return jsonResponse({
            error: "Análise do YouTube temporariamente indisponível. Tente novamente mais tarde.",
          }, 503);
        }

        const analysisSignal = AbortSignal.any([request.signal, AbortSignal.timeout(180_000)]);
        try {
          const result = await analyzeYouTubeWithGeminiPilot({
            url: input.url,
            ...(typeof input.duration === "number" ? { duration: input.duration } : {}),
            ...(typeof input.goal === "string" ? { goal: input.goal } : {}),
            ...(typeof input.minClipSeconds === "number" ? { minClipSeconds: input.minClipSeconds } : {}),
            ...(typeof input.maxClipSeconds === "number" ? { maxClipSeconds: input.maxClipSeconds } : {}),
            ...(typeof input.maxClips === "number" ? { maxClips: input.maxClips } : {}),
            ...(typeof input.selectionMode === "string" ? { selectionMode: input.selectionMode as "best-moments" | "sequential" | "hybrid" } : {}),
            consent: { acceptedFreeTierDataUse: true, videoVisibility: "public" },
          }, apiKey, fetch, analysisSignal);
          return jsonResponse({ ok: true, ...result }, 200);
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (analysisSignal.aborted) {
            return jsonResponse({ error: "A análise excedeu o tempo limite. Tente novamente." }, 504);
          }
          const upstreamStatus = error instanceof GeminiProviderError ? error.status : 502;
          const status = [400, 401, 403, 429, 502, 503, 504].includes(upstreamStatus) ? upstreamStatus : 502;
          // Provider exception messages may contain request details or credentials.
          return jsonResponse({ error: "Não foi possível analisar o vídeo. Tente novamente." }, status);
        }
      },
    },
  },
});
