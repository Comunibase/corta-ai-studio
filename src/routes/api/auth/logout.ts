import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { clearSupabaseSessionCookies } from "@/lib/supabase-auth.server";

export const Route = createFileRoute("/api/auth/logout")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return Response.json({ error: "Origem da solicitação não permitida." }, { status: 403 });
        }
        const headers = new Headers({ "cache-control": "no-store" });
        for (const value of clearSupabaseSessionCookies(new URL(request.url).protocol === "https:")) {
          headers.append("set-cookie", value);
        }
        return Response.json({ ok: true }, { headers });
      },
    },
  },
});
