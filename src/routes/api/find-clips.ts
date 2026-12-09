import { createFileRoute } from "@tanstack/react-router";

import { hasValidPrivateTestSession } from "@/lib/private-test-session.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { readLimitedBody } from "@/lib/limited-body.server";
import { findClipsInputSchema } from "@/lib/clips.functions";
import { normalizeClips, selectClipsAcrossTimeline } from "@/lib/clips";
import { selectClipsWithGemini, GeminiClipSelectionProviderError } from "@/lib/gemini-clip-selection.server";

const MAX_REQUEST_BYTES = 6 * 1024 * 1024;

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/find-clips")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let stage = "origin-check";
        try {
          if (!isSameOriginBrowserRequest(request)) {
            return jsonResponse({ ok: false, message: "Origem da solicitação não permitida." }, 403);
          }

          stage = "authentication";
          if (!await hasValidPrivateTestSession(request)) {
            return jsonResponse({ ok: false, message: "Libere o acesso privado de testes antes de selecionar cortes." }, 401);
          }

          const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
          if (contentType !== "application/json") {
            return jsonResponse({ ok: false, message: "Formato de solicitação inválido." }, 415);
          }

          let raw: unknown;
          stage = "reading-request-body";
          try {
            const body = await readLimitedBody(
              request.body,
              MAX_REQUEST_BYTES,
              AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
            );
            raw = JSON.parse(new TextDecoder().decode(body)) as unknown;
          } catch (error) {
            if (request.signal.aborted) return new Response(null, { status: 499 });
            if (error instanceof RangeError) {
              return jsonResponse({ ok: false, message: "A transcrição excede o limite permitido para seleção." }, 413);
            }
            return jsonResponse({ ok: false, message: "Não foi possível ler os dados da transcrição." }, 400);
          }

          stage = "validating-selection-input";
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            return jsonResponse({ ok: false, message: "A transcrição ou as configurações de corte são inválidas." }, 400);
          }
          const record = raw as Record<string, unknown>;
          const parsed = findClipsInputSchema.safeParse(record);
          if (!parsed.success) {
            return jsonResponse({ ok: false, message: "A transcrição ou as configurações de corte são inválidas." }, 400);
          }
          if (!record["consent"] || typeof record["consent"] !== "object" ||
              (record["consent"] as Record<string, unknown>)["acceptedFreeTierDataUse"] !== true ||
              (record["consent"] as Record<string, unknown>)["videoVisibility"] !== "test") {
            return jsonResponse({
              ok: false,
              message: "Antes de enviar a transcrição e os quadros ao Google Gemini, confirme o uso do nível gratuito para este vídeo de teste.",
            }, 400);
          }

          const apiKey = process.env["GEMINI_API_KEY"];
          if (!apiKey) {
            return jsonResponse({ ok: false, message: "GEMINI_API_KEY não configurada no servidor." }, 503);
          }

          stage = "calling-gemini";
          try {
            const signal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);
            const output = await selectClipsWithGemini(
              parsed.data,
              { acceptedFreeTierDataUse: true, videoVisibility: "test" },
              apiKey,
              fetch,
              signal,
            );
            const data = parsed.data;
            const clips = normalizeClips(output.clips, data.duration)
              .filter((clip) => clip.end - clip.start >= data.minClipSeconds && clip.end - clip.start <= data.maxClipSeconds);
            const distributedClips = selectClipsAcrossTimeline(clips, data.maxClips, data.duration);
            if (!distributedClips.length) {
              return jsonResponse({ ok: false, message: "Não encontrei bons trechos neste vídeo." }, 422);
            }
            return jsonResponse({ ok: true, clips: distributedClips }, 200);
          } catch (error) {
            if (request.signal.aborted || (error as Error)?.name === "AbortError") {
              return new Response(null, { status: 499 });
            }
            const upstreamStatus = error instanceof GeminiClipSelectionProviderError ? error.status : 502;
            const safeStatus = [401, 403, 429, 503, 504].includes(upstreamStatus) ? upstreamStatus : 502;
            const errorType = error instanceof Error ? error.name.slice(0, 80) : "UnknownError";
            console.error("find-clips Gemini provider failure", {
              name: errorType,
              status: upstreamStatus,
            });
            return jsonResponse({
              ok: false,
              message: "Falha ao selecionar os cortes. Verifique a chave e a disponibilidade do Gemini.",
              diagnostic: {
                stage: "calling-gemini",
                errorType,
                status: upstreamStatus,
              },
            }, safeStatus);
          }
        } catch (error) {
          const errorType = error instanceof Error ? error.name.slice(0, 80) : "UnknownError";
          console.error("find-clips unexpected route failure", { stage, errorType });
          return jsonResponse({
            ok: false,
            message: "Erro interno durante a seleção.",
            diagnostic: { stage, errorType },
          }, 500);
        }
      },
    },
  },
});
