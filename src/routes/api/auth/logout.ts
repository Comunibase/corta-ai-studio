import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import {
  clearSupabaseSessionCookies,
  readSupabaseSession,
  revokeSupabaseSession,
} from "@/lib/supabase-auth.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return Response.json(
            { error: "Origem da solicitação não permitida." },
            { status: 403, headers: { "cache-control": "no-store" } },
          );
        }

        // Revoke this device's session when possible, but never keep local
        // credentials just because Supabase is temporarily unavailable.
        const { accessToken } = readSupabaseSession(request);
        if (accessToken) await revokeSupabaseSession(accessToken);

        const headers = new Headers({ "cache-control": "no-store" });
        for (const value of clearSupabaseSessionCookies(new URL(request.url).protocol === "https:")) {
          headers.append("set-cookie", value);
        }
        return Response.json({ ok: true }, { headers });
      },
    },
  },
});
