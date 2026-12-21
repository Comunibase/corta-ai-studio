import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { readLimitedBody } from "@/lib/limited-body.server";
import {
  suggestHookPhraseWithGemini,
  GeminiHookPhraseProviderError,
} from "@/lib/gemini-hook-phrase.server";

const MAX_REQUEST_BYTES = 128 * 1024;

const hookPhraseInputSchema = z.object({
  transcript: z.string().trim().min(1).max(8000),
  title: z.string().trim().max(200).optional(),
});

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/hook-phrase")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let stage = "origin-check";
        try {
          if (!isSameOriginBrowserRequest(request)) {
            return jsonResponse({ ok: false, message: "Origem da solicitação não permitida." }, 403);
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
              return jsonResponse({ ok: false, message: "O texto do corte excede o limite permitido." }, 413);
            }
            return jsonResponse({ ok: false, message: "Não foi possível ler o texto do corte." }, 400);
          }
          stage = "validating-request";
          if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
            return jsonResponse({ ok: false, message: "Texto do corte inválido para sugerir o gancho." }, 400);
          }
          const parsed = hookPhraseInputSchema.safeParse(raw);
          if (!parsed.success) {
            return jsonResponse({ ok: false, message: "Texto do corte inválido para sugerir o gancho." }, 400);
          }
          const apiKey = process.env["GEMINI_API_KEY"];
          if (!apiKey) {
            return jsonResponse({ ok: false, message: "Chave do Gemini não configurada no servidor." }, 503);
          }
          stage = "calling-gemini";
          try {
            const signal = AbortSignal.any([request.signal, AbortSignal.timeout(30_000)]);
            const result = await suggestHookPhraseWithGemini(
              {
                transcript: parsed.data.transcript,
                ...(parsed.data.title ? { title: parsed.data.title } : {}),
              },
              apiKey,
              fetch,
              signal,
            );
            return jsonResponse({ ok: true, hookPhrase: result.hookPhrase }, 200);
          } catch (error) {
            if (request.signal.aborted || (error as Error)?.name === "AbortError") {
              return new Response(null, { status: 499 });
            }
            const upstreamStatus = error instanceof GeminiHookPhraseProviderError ? error.status : 502;
            const safeStatus = [401, 403, 429, 503, 504].includes(upstreamStatus) ? upstreamStatus : 502;
            const errorType = error instanceof Error ? error.name.slice(0, 80) : "UnknownError";
            console.error("hook-phrase Gemini provider failure", { name: errorType, status: upstreamStatus });
            return jsonResponse(
              { ok: false, message: "A IA não conseguiu sugerir o gancho agora. Tente de novo." },
              safeStatus,
            );
          }
        } catch (error) {
          const errorType = error instanceof Error ? error.name.slice(0, 80) : "UnknownError";
          console.error("hook-phrase unexpected route failure", { stage, errorType });
          return jsonResponse({ ok: false, message: "Não foi possível sugerir o gancho agora." }, 500);
        }
      },
    },
  },
});
