import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import {
  clearPrivateTestCookie,
  createPrivateTestCookie,
  getPrivateTestSecret,
  hasValidPrivateTestSession,
  privateTestCredentialsMatch,
} from "@/lib/private-test-session.server";

function response(body: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store", "pragma": "no-cache" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/test-session")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const enabled = getPrivateTestSecret() !== null;
        const authenticated = enabled && await hasValidPrivateTestSession(request);
        return response({ enabled, authenticated });
      },
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return response({ error: "Origem da solicitação não permitida." }, 403);
        }
        if (!getPrivateTestSecret()) {
          return response({ error: "O acesso privado de testes ainda não foi configurado no servidor." }, 503);
        }
        const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
        if (contentType !== "application/json") return response({ error: "Envie a chave de acesso em JSON." }, 415);
        const rawLength = request.headers.get("content-length");
        const length = rawLength === null ? 0 : Number(rawLength);
        if (rawLength !== null && (!/^\d+$/.test(rawLength) || !Number.isSafeInteger(length))) {
          return response({ error: "Tamanho da solicitação inválido." }, 400);
        }
        if (length > 1_024) return response({ error: "Solicitação muito grande." }, 413);
        const sessionSignal = AbortSignal.any([request.signal, AbortSignal.timeout(5_000)]);
        let body: unknown;
        try {
          const bounded = await readLimitedBody(request.body, 1_024, sessionSignal);
          body = JSON.parse(new TextDecoder().decode(bounded)) as unknown;
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (sessionSignal.aborted) return response({ error: "A validação da sessão excedeu o tempo limite. Tente novamente." }, 504);
          if (error instanceof RangeError) return response({ error: "Solicitação muito grande." }, 413);
          return response({ error: "Informe uma chave de acesso válida." }, 400);
        }
        const key = body && typeof body === "object" && !Array.isArray(body)
          ? (body as { key?: unknown }).key
          : null;
        if (typeof key !== "string" || !privateTestCredentialsMatch(key)) {
          return response({ error: "Chave de acesso incorreta." }, 401);
        }
        const cookie = await createPrivateTestCookie(
          getPrivateTestSecret()!,
          new URL(request.url).protocol === "https:",
        );
        return response({ ok: true }, 200, [cookie]);
      },
      DELETE: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return response({ error: "Origem da solicitação não permitida." }, 403);
        }
        return response({ ok: true }, 200, [clearPrivateTestCookie(new URL(request.url).protocol === "https:")]);
      },
    },
  },
});
