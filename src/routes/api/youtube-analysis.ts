import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import {
  createSupabaseSessionCookies,
  readSupabaseSession,
  refreshSupabaseSession,
  verifySupabaseAccessToken,
} from "@/lib/supabase-auth.server";
import { analyzeYouTubeWithGeminiPilot } from "@/lib/gemini-youtube.server";

export const Route = createFileRoute("/api/youtube-analysis")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return Response.json({ error: "Origem da solicitação não permitida." }, { status: 403 });
        }
        const length = Number(request.headers.get("content-length") ?? 0);
        if (!Number.isFinite(length) || length > 8_192) {
          return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
        }
        const session = readSupabaseSession(request);
        let accessToken = session.accessToken;
        let refreshed: Awaited<ReturnType<typeof refreshSupabaseSession>> = null;
        let user = accessToken ? await verifySupabaseAccessToken(accessToken) : null;
        if (!user && session.refreshToken) {
          refreshed = await refreshSupabaseSession(session.refreshToken);
          if (refreshed) {
            accessToken = refreshed.access_token;
            user = await verifySupabaseAccessToken(accessToken);
          }
        }
        if (!user || !accessToken) {
          return Response.json({ error: "Entre na sua conta para analisar vídeos do YouTube." }, { status: 401 });
        }
        let body: unknown;
        try { body = await request.json(); } catch {
          return Response.json({ error: "Dados da análise inválidos." }, { status: 400 });
        }
        if (!body || typeof body !== "object") {
          return Response.json({ error: "Dados da análise inválidos." }, { status: 400 });
        }
        const input = body as {
          url?: unknown; duration?: unknown; goal?: unknown;
          consent?: { acceptedFreeTierDataUse?: unknown; videoVisibility?: unknown };
        };
        if (typeof input.url !== "string" ||
            (input.duration !== undefined && typeof input.duration !== "number") ||
            (input.goal !== undefined && typeof input.goal !== "string") ||
            input.consent?.acceptedFreeTierDataUse !== true ||
            input.consent.videoVisibility !== "public") {
          return Response.json({ error: "Confirme que o vídeo é público e autorize o uso do nível gratuito." }, { status: 400 });
        }
        const apiKey = process.env["GEMINI_API_KEY"];
        if (!apiKey) {
          return Response.json({ error: "Análise do YouTube indisponível: GEMINI_API_KEY não configurada no servidor." }, { status: 503 });
        }
        try {
          const result = await analyzeYouTubeWithGeminiPilot({
            url: input.url,
            ...(typeof input.duration === "number" ? { duration: input.duration } : {}),
            ...(typeof input.goal === "string" ? { goal: input.goal } : {}),
            consent: { acceptedFreeTierDataUse: true, videoVisibility: "public" },
          }, apiKey, fetch, request.signal);
          const headers = new Headers({ "cache-control": "no-store" });
          if (refreshed) {
            for (const value of createSupabaseSessionCookies(
              refreshed,
              new URL(request.url).protocol === "https:",
            )) headers.append("set-cookie", value);
          }
          return Response.json({ ok: true, ...result }, { headers });
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          const message = error instanceof Error ? error.message : "Falha ao analisar o vídeo.";
          return Response.json({ error: message }, { status: 422, headers: { "cache-control": "no-store" } });
        }
      },
    },
  },
});
