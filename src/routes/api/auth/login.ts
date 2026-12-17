import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { createSupabaseSessionCookies, getSupabaseAuthConfig } from "@/lib/supabase-auth.server";
import { getPrivateTestSecret } from "@/lib/private-test-session.server";

function jsonResponse(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/auth/login")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (getPrivateTestSecret()) {
          return jsonResponse({ error: "Login e cadastro estão desativados durante os testes privados." }, 404);
        }
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }
        const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (contentType !== "application/json") {
          return jsonResponse({ error: "Envie os dados de login em JSON." }, 415);
        }
        const rawLength = request.headers.get("content-length");
        const length = rawLength === null ? 0 : Number(rawLength);
        if (rawLength !== null && (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(length))) {
          return jsonResponse({ error: "Tamanho da solicitação inválido." }, 400);
        }
        if (length > 8_192) {
          return jsonResponse({ error: "Solicitação muito grande." }, 413);
        }
        const config = getSupabaseAuthConfig();
        if (!config) {
          return jsonResponse({ error: "Autenticação ainda não configurada no servidor." }, 503);
        }
        const loginSignal = AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]);
        let body: unknown;
        try {
          const boundedBody = await readLimitedBody(request.body, 8_192, loginSignal);
          body = JSON.parse(new TextDecoder().decode(boundedBody)) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (loginSignal.aborted) return jsonResponse({ error: "O envio excedeu o tempo limite. Tente novamente." }, 504);
          if (error instanceof RangeError) {
            return jsonResponse({ error: "Solicitação muito grande." }, 413);
          }
          return jsonResponse({ error: "Informe e-mail e senha válidos." }, 400);
        }
        const rawEmail = body && typeof body === "object" ? (body as { email?: unknown }).email : null;
        const email = typeof rawEmail === "string" ? rawEmail.trim() : rawEmail;
        const password = body && typeof body === "object" ? (body as { password?: unknown }).password : null;
        if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== "string" || password.length < 1 || password.length > 256) {
          return jsonResponse({ error: "Informe e-mail e senha válidos." }, 400);
        }
        try {
          const upstream = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: { apikey: config.anonKey, "content-type": "application/json" },
            body: JSON.stringify({ email, password }),
            signal: loginSignal,
          });
          if (!upstream.ok) {
            if (upstream.status === 400 || upstream.status === 401) {
              return jsonResponse({ error: "E-mail ou senha incorretos." }, 401);
            }
            if (upstream.status === 429) {
              return jsonResponse({ error: "Muitas tentativas de autenticação. Aguarde e tente novamente." }, 429);
            }
            return jsonResponse({ error: "Serviço de autenticação temporariamente indisponível." }, 502);
          }
          const session: unknown = await upstream.json();
          if (!session || typeof session !== "object" ||
              typeof (session as { access_token?: unknown }).access_token !== "string" ||
              typeof (session as { refresh_token?: unknown }).refresh_token !== "string" ||
              !(session as { access_token: string }).access_token.trim() ||
              !(session as { refresh_token: string }).refresh_token.trim() ||
              (session as { access_token: string }).access_token.length > 8_192 ||
              (session as { refresh_token: string }).refresh_token.length > 8_192 ||
              ((session as { expires_in?: unknown }).expires_in !== undefined &&
                (typeof (session as { expires_in?: unknown }).expires_in !== "number" ||
                  !Number.isFinite((session as { expires_in: number }).expires_in) ||
                  (session as { expires_in: number }).expires_in <= 0))) {
            return jsonResponse({ error: "Resposta de autenticação inválida." }, 502);
          }
          const headers = new Headers({ "cache-control": "no-store" });
          for (const value of createSupabaseSessionCookies(
            session as { access_token: string; refresh_token: string; expires_in?: number },
            new URL(request.url).protocol === "https:",
          )) headers.append("set-cookie", value);
          return Response.json({ ok: true }, { headers });
        } catch {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (loginSignal.aborted) return jsonResponse({ error: "A autenticação excedeu o tempo limite. Tente novamente." }, 504);
          return jsonResponse({ error: "Serviço de autenticação indisponível." }, 502);
        }
      },
    },
  },
});
