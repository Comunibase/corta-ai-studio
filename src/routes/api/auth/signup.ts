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

export const Route = createFileRoute("/api/auth/signup")({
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
          return jsonResponse({ error: "Envie os dados do cadastro em JSON." }, 415);
        }
        const rawLength = request.headers.get("content-length");
        const length = rawLength === null ? 0 : Number(rawLength);
        if (rawLength !== null && (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(length))) {
          return jsonResponse({ error: "Tamanho da solicitação inválido." }, 400);
        }
        if (length > 8_192) {
          return jsonResponse({ error: "Solicitação muito grande." }, 413);
        }

        let body: unknown;
        try {
          const boundedBody = await readLimitedBody(request.body, 8_192, request.signal);
          body = JSON.parse(new TextDecoder().decode(boundedBody)) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof RangeError) return jsonResponse({ error: "Solicitação muito grande." }, 413);
          return jsonResponse({ error: "Informe um e-mail e uma senha válidos." }, 400);
        }

        const email = body && typeof body === "object" ? (body as { email?: unknown }).email : null;
        const password = body && typeof body === "object" ? (body as { password?: unknown }).password : null;
        if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== "string" || password.length < 8 || password.length > 256) {
          return jsonResponse({ error: "Use um e-mail válido e uma senha com pelo menos 8 caracteres." }, 400);
        }

        const config = getSupabaseAuthConfig();
        if (!config) {
          return jsonResponse({ error: "Cadastro ainda não está configurado no servidor. Falta conectar a autenticação própria do Corta AI Studio." }, 503);
        }

        try {
          const upstream = await fetch(`${config.url}/auth/v1/signup`, {
            method: "POST",
            headers: { apikey: config.anonKey, "content-type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
            signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
          });
          if (!upstream.ok) {
            return jsonResponse({
              error: upstream.status === 429
                ? "Muitas tentativas de cadastro. Aguarde um pouco e tente novamente."
                : "Não foi possível concluir o cadastro. Confira os dados ou tente novamente mais tarde.",
            }, upstream.status === 429 ? 429 : 400);
          }

          const payload: unknown = await upstream.json();
          const session = payload && typeof payload === "object" ? payload as {
            access_token?: unknown;
            refresh_token?: unknown;
            expires_in?: unknown;
          } : null;

          if (!session?.access_token && !session?.refresh_token) {
            return jsonResponse({ ok: true, confirmationRequired: true }, 200);
          }
          if (typeof session.access_token !== "string" || typeof session.refresh_token !== "string" ||
              !session.access_token.trim() || !session.refresh_token.trim() ||
              session.access_token.length > 8_192 || session.refresh_token.length > 8_192 ||
              (session.expires_in !== undefined &&
                (typeof session.expires_in !== "number" || !Number.isFinite(session.expires_in) || session.expires_in <= 0))) {
            return jsonResponse({ error: "O provedor retornou uma resposta de cadastro inválida." }, 502);
          }

          const headers = new Headers({ "cache-control": "no-store" });
          for (const value of createSupabaseSessionCookies({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
            ...(typeof session.expires_in === "number" ? { expires_in: session.expires_in } : {}),
          }, new URL(request.url).protocol === "https:")) {
            headers.append("set-cookie", value);
          }
          return Response.json({ ok: true, confirmationRequired: false }, { headers });
        } catch {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          return jsonResponse({ error: "Serviço de cadastro indisponível." }, 502);
        }
      },
    },
  },
});
