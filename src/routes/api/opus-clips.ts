import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { authenticateSupabaseRequest } from "@/lib/supabase-auth.server";
import { parseYouTubeUrl } from "@/lib/youtube";

const OPUS_API = "https://api.opus.pro/api";

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

function opusHeaders(apiKey: string) {
  const headers = new Headers({
    authorization: `Bearer ${apiKey}`,
    accept: "application/json",
  });
  const orgId = process.env["OPUSCLIP_ORG_ID"];
  if (orgId) headers.set("x-opus-org-id", orgId);
  return headers;
}

export const Route = createFileRoute("/api/opus-clips")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }
        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          return jsonResponse({ error: "Entre na sua conta para gerar os cortes." }, 401, auth.setCookies);
        }

        const apiKey = process.env["OPUSCLIP_API_KEY"];
        if (!apiKey) {
          return jsonResponse({
            error: "O motor de geração ainda não está conectado. Configure OPUSCLIP_API_KEY no servidor.",
            code: "OPUSCLIP_NOT_CONFIGURED",
          }, 503, auth.setCookies);
        }

        let input: Record<string, unknown>;
        try {
          const raw = await request.text();
          if (raw.length > 8_192) return jsonResponse({ error: "Solicitação muito grande." }, 413, auth.setCookies);
          input = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return jsonResponse({ error: "Dados da solicitação inválidos." }, 400, auth.setCookies);
        }

        const parsed = typeof input.url === "string" ? parseYouTubeUrl(input.url) : null;
        const layout = input.layout === "landscape" ? "landscape" : input.layout === "portrait" ? "portrait" : null;
        if (!parsed || !layout || input.consent !== true) {
          return jsonResponse({ error: "Informe um link válido, escolha o formato e confirme que tem autorização para processar o vídeo." }, 400, auth.setCookies);
        }

        const minClipSeconds = typeof input.minClipSeconds === "number" && Number.isInteger(input.minClipSeconds)
          ? Math.max(15, Math.min(90, input.minClipSeconds)) : 15;
        const maxClipSeconds = typeof input.maxClipSeconds === "number" && Number.isInteger(input.maxClipSeconds)
          ? Math.max(minClipSeconds, Math.min(180, input.maxClipSeconds)) : 90;
        const goal = typeof input.goal === "string" ? input.goal.trim().slice(0, 300) : "";

        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(45_000)]);
        try {
          const upstream = await fetch(`${OPUS_API}/clip-projects`, {
            method: "POST",
            headers: new Headers({
              ...Object.fromEntries(opusHeaders(apiKey)),
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              videoUrl: parsed.canonicalUrl,
              curationPref: {
                model: "ClipAnything",
                clipDurations: [[minClipSeconds, maxClipSeconds]],
                genre: "Auto",
                customPrompt: goal || "Find real, self-contained hooks, jokes, surprising moments and strong narrative peaks throughout the entire video. Preserve the complete setup and payoff; do not cut in the middle of a thought or punchline.",
              },
              renderPref: {
                layoutAspectRatio: layout,
              },
              importPreference: {
                sourceLang: "pt",
              },
            }),
            signal,
          });
          const payload = await upstream.json().catch(() => ({})) as Record<string, unknown>;
          if (!upstream.ok) {
            const detail = typeof payload.message === "string" ? payload.message : typeof payload.error === "string" ? payload.error : "O serviço de geração recusou a solicitação.";
            const status = upstream.status === 401 || upstream.status === 403 ? 502 : upstream.status === 429 ? 429 : 502;
            return jsonResponse({ error: detail, code: "OPUSCLIP_REQUEST_FAILED" }, status, auth.setCookies);
          }
          const projectId = typeof payload.projectId === "string" ? payload.projectId : typeof payload.id === "string" ? payload.id : null;
          if (!projectId) {
            return jsonResponse({ error: "O serviço aceitou a solicitação, mas não retornou o identificador do projeto." }, 502, auth.setCookies);
          }
          return jsonResponse({ ok: true, projectId, status: "processing", provider: "opusclip" }, 202, auth.setCookies);
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (signal.aborted) return jsonResponse({ error: "O envio ao motor de cortes excedeu o tempo limite." }, 504, auth.setCookies);
          return jsonResponse({ error: "Não foi possível iniciar a geração dos cortes no momento." }, 502, auth.setCookies);
        }
      },

      GET: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }
        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          return jsonResponse({ error: "Entre na sua conta para consultar os cortes." }, 401, auth.setCookies);
        }
        const apiKey = process.env["OPUSCLIP_API_KEY"];
        if (!apiKey) return jsonResponse({ error: "OPUSCLIP_API_KEY não está configurada no servidor." }, 503, auth.setCookies);

        const projectId = new URL(request.url).searchParams.get("projectId") ?? "";
        if (!/^[A-Za-z0-9._-]{4,160}$/.test(projectId)) {
          return jsonResponse({ error: "Identificador do projeto inválido." }, 400, auth.setCookies);
        }

        const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
        try {
          const query = new URLSearchParams({ q: "findByProjectId", projectId, pageNum: "1", pageSize: "50" });
          const upstream = await fetch(`${OPUS_API}/exportable-clips?${query.toString()}`, {
            headers: opusHeaders(apiKey),
            signal,
          });
          const payload = await upstream.json().catch(() => ({})) as unknown;
          if (!upstream.ok) {
            return jsonResponse({ error: "Não foi possível consultar os cortes no serviço de edição." }, 502, auth.setCookies);
          }
          const clips = Array.isArray(payload) ? payload : (
            payload && typeof payload === "object" && Array.isArray((payload as { data?: unknown }).data)
              ? (payload as { data: unknown[] }).data : []
          );
          return jsonResponse({ ok: true, ready: clips.length > 0, clips }, 200, auth.setCookies);
        } catch {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          return jsonResponse({ error: "Falha ao consultar o processamento dos cortes." }, 502, auth.setCookies);
        }
      },
    },
  },
});
