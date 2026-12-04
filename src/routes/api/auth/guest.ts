import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import {
  authenticateSupabaseRequest,
  createSupabaseAnonymousSession,
  createSupabaseSessionCookies,
} from "@/lib/supabase-auth.server";

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/auth/guest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }

        const current = await authenticateSupabaseRequest(request);
        if (current.user) {
          return jsonResponse({
            ok: true,
            mode: current.user.isAnonymous ? "guest" : "account",
          }, 200, current.setCookies);
        }

        // Guest access is deliberately opt-in at the server environment level.
        // It must remain disabled until Supabase anonymous sign-ins, CAPTCHA,
        // quota storage and the runtime secrets are configured.
        if (process.env["CORTA_GUEST_TRANSCRIPTION_ENABLED"] !== "true") {
          return jsonResponse({
            error: "O modo de testes sem conta ainda não foi habilitado no servidor.",
          }, 503, current.setCookies);
        }

        const captchaToken = request.headers.get("x-supabase-captcha-token")?.trim();
        if (process.env["SUPABASE_CAPTCHA_REQUIRED"] === "true" && !captchaToken) {
          return jsonResponse({
            error: "A verificação de segurança é necessária para iniciar uma sessão temporária.",
          }, 400, current.setCookies);
        }

        const session = await createSupabaseAnonymousSession(captchaToken || undefined);
        if (!session) {
          return jsonResponse({
            error: "Não foi possível iniciar a sessão temporária. Verifique a configuração de acesso anônimo no Supabase.",
          }, 503, current.setCookies);
        }

        const cookies = createSupabaseSessionCookies(
          session,
          new URL(request.url).protocol === "https:",
        );
        return jsonResponse({ ok: true, mode: "guest" }, 200, cookies);
      },
    },
  },
});
