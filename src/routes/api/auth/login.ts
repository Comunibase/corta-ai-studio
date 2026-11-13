import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { createSupabaseSessionCookies, getSupabaseAuthConfig } from "@/lib/supabase-auth.server";

export const Route = createFileRoute("/api/auth/login")({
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
        const config = getSupabaseAuthConfig();
        if (!config) {
          return Response.json({ error: "Autenticação ainda não configurada no servidor." }, { status: 503 });
        }
        let body: unknown;
        try {
          const boundedBody = await readLimitedBody(request.body, 8_192, request.signal);
          body = JSON.parse(await boundedBody.text()) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof RangeError) {
            return Response.json({ error: "Solicitação muito grande." }, { status: 413 });
          }
          return Response.json({ error: "Informe e-mail e senha válidos." }, { status: 400 });
        }
        const email = body && typeof body === "object" ? (body as { email?: unknown }).email : null;
        const password = body && typeof body === "object" ? (body as { password?: unknown }).password : null;
        if (typeof email !== "string" || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
            typeof password !== "string" || password.length < 1 || password.length > 256) {
          return Response.json({ error: "Informe e-mail e senha válidos." }, { status: 400 });
        }
        try {
          const upstream = await fetch(`${config.url}/auth/v1/token?grant_type=password`, {
            method: "POST",
            headers: { apikey: config.anonKey, "content-type": "application/json" },
            body: JSON.stringify({ email: email.trim(), password }),
            signal: request.signal,
          });
          if (!upstream.ok) {
            return Response.json({ error: upstream.status === 400 || upstream.status === 401
              ? "E-mail ou senha incorretos."
              : "Não foi possível autenticar agora." }, { status: upstream.status === 429 ? 429 : 401 });
          }
          const session: unknown = await upstream.json();
          if (!session || typeof session !== "object" ||
              typeof (session as { access_token?: unknown }).access_token !== "string" ||
              typeof (session as { refresh_token?: unknown }).refresh_token !== "string") {
            return Response.json({ error: "Resposta de autenticação inválida." }, { status: 502 });
          }
          const headers = new Headers({ "cache-control": "no-store" });
          for (const value of createSupabaseSessionCookies(
            session as { access_token: string; refresh_token: string; expires_in?: number },
            new URL(request.url).protocol === "https:",
          )) headers.append("set-cookie", value);
          return Response.json({ ok: true }, { headers });
        } catch {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          return Response.json({ error: "Serviço de autenticação indisponível." }, { status: 502 });
        }
      },
    },
  },
});
