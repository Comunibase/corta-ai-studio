import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { authenticateSupabaseRequest } from "@/lib/supabase-auth.server";
import { analyzeYouTubeWithGeminiPilot } from "@/lib/gemini-youtube.server";
import { consumeAiQuota } from "@/lib/transcription-quota.server";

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

        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          return jsonResponse({ error: "Entre na sua conta para analisar vídeos do YouTube." }, 401, auth.setCookies);
        }

        const contentLength = request.headers.get("content-length");
        const declared = contentLength === null ? 0 : Number(contentLength);
        if (contentLength !== null && (!/^\d+$/.test(contentLength) || !Number.isSafeInteger(declared))) {
          return jsonResponse({ error: "Tamanho da solicitação inválido." }, 400, auth.setCookies);
        }
        if (declared > MAX_REQUEST_BYTES) {
          return jsonResponse({ error: "Solicitação muito grande." }, 413, auth.setCookies);
        }

        const bodySignal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        let input: {
          url?: unknown;
          duration?: unknown;
          goal?: unknown;
          consent?: { acceptedFreeTierDataUse?: unknown; videoVisibility?: unknown };
        };
        try {
          const body = await readLimitedBody(request.body, MAX_REQUEST_BYTES, bodySignal);
          input = JSON.parse(await body.text()) as typeof input;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (bodySignal.aborted) return jsonResponse({ error: "O envio excedeu o tempo limite. Tente novamente." }, 504, auth.setCookies);
          if (error instanceof RangeError) {
            return jsonResponse({ error: "Solicitação muito grande." }, 413, auth.setCookies);
          }
          return jsonResponse({ error: "Dados da análise inválidos." }, 400, auth.setCookies);
        }

        if (!input || typeof input !== "object" || Array.isArray(input) ||
            typeof input.url !== "string" ||
            (input.duration !== undefined &&
              (typeof input.duration !== "number" || !Number.isFinite(input.duration))) ||
            (input.goal !== undefined &&
              (typeof input.goal !== "string" || input.goal.length > 300)) ||
            input.consent?.acceptedFreeTierDataUse !== true ||
            input.consent.videoVisibility !== "public") {
          return jsonResponse({
            error: "Informe um link válido, confirme que o vídeo é público e autorize o uso do nível gratuito.",
          }, 400, auth.setCookies);
        }

        const quota = await consumeAiQuota(auth.user.id, "youtube_analysis", 1, auth.user.isAnonymous);
        if (!quota.ok) {
          if (quota.reason === "exceeded") {
            return jsonResponse({ error: "Limite diário de análises do YouTube atingido." }, 429, auth.setCookies);
          }
          return jsonResponse({ error: "O controle de uso da IA está indisponível. A análise foi bloqueada por segurança." }, 503, auth.setCookies);
        }

        const apiKey = process.env["GEMINI_API_KEY"];
        if (!apiKey) {
          return jsonResponse({
            error: "Análise do YouTube indisponível: GEMINI_API_KEY não configurada no servidor.",
          }, 503, auth.setCookies);
        }

        const analysisSignal = AbortSignal.any([request.signal, AbortSignal.timeout(180_000)]);
        try {
          const result = await analyzeYouTubeWithGeminiPilot({
            url: input.url,
            ...(typeof input.duration === "number" ? { duration: input.duration } : {}),
            ...(typeof input.goal === "string" ? { goal: input.goal } : {}),
            consent: { acceptedFreeTierDataUse: true, videoVisibility: "public" },
          }, apiKey, fetch, analysisSignal);
          return jsonResponse({ ok: true, ...result }, 200, auth.setCookies);
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (analysisSignal.aborted) {
            return jsonResponse({ error: "A análise excedeu o tempo limite. Tente novamente." }, 504, auth.setCookies);
          }
          const message = error instanceof Error ? error.message : "Falha ao analisar o vídeo.";
          return jsonResponse({ error: message }, 422, auth.setCookies);
        }
      },
    },
  },
});
