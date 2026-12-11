import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
  GeminiHookSegmentProviderError,
  suggestHookSegmentWithGemini,
} from "@/lib/gemini-hook-segment.server";
import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";

const MAX_REQUEST_BYTES = 128 * 1024;

const hookSegmentPhraseSchema = z.object({
  text: z.string().trim().min(1).max(500),
  start: z.number().finite().nonnegative(),
  end: z.number().finite().positive(),
});

const hookSegmentInputSchema = z
  .object({
    title: z.string().trim().max(200).optional(),
    clipStart: z.number().finite().nonnegative(),
    clipEnd: z.number().finite().positive(),
    phrases: z.array(hookSegmentPhraseSchema).min(1).max(200),
  })
  .superRefine((input, ctx) => {
    if (input.clipEnd <= input.clipStart) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clipEnd"],
        message: "clipEnd must be after clipStart",
      });
      return;
    }
    input.phrases.forEach((phrase, index) => {
      if (phrase.end <= phrase.start) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phrases", index, "end"],
          message: "phrase end must be after phrase start",
        });
      }
      if (phrase.start < input.clipStart || phrase.end > input.clipEnd) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["phrases", index],
          message: "phrase must be inside the clip",
        });
      }
    });
  });

function jsonResponse(body: Record<string, unknown>, status: number) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/hook-segment")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let stage = "read" as "read" | "provider" | "unexpected";
        try {
          if (!isSameOriginBrowserRequest(request)) {
            return jsonResponse(
              { ok: false, message: "Origem da solicitação não permitida." },
              403,
            );
          }
          if (!(request.headers.get("content-type") ?? "").includes("application/json")) {
            return jsonResponse(
              { ok: false, message: "Envie JSON para achar o trecho gancho." },
              415,
            );
          }
          const rawBody = await readLimitedBody(
            request.body,
            MAX_REQUEST_BYTES,
            AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
          );
          let payload: unknown;
          try {
            payload = JSON.parse(new TextDecoder().decode(rawBody)) as unknown;
          } catch {
            return jsonResponse(
              { ok: false, message: "Não foi possível ler a transcrição do corte." },
              400,
            );
          }
          const parsed = hookSegmentInputSchema.safeParse(payload);
          if (!parsed.success) {
            return jsonResponse(
              { ok: false, message: "Transcrição do corte inválida para achar o trecho gancho." },
              400,
            );
          }
          const apiKey = process.env["GEMINI_API_KEY"];
          if (!apiKey) {
            return jsonResponse(
              { ok: false, message: "Chave do Gemini não configurada no servidor." },
              503,
            );
          }
          stage = "provider";
          const hookSegment = await suggestHookSegmentWithGemini(
            {
              title: parsed.data.title,
              clipStart: parsed.data.clipStart,
              clipEnd: parsed.data.clipEnd,
              phrases: parsed.data.phrases,
            },
            apiKey,
            fetch,
            request.signal,
          );
          return jsonResponse({ ok: true, hookSegment }, 200);
        } catch (error) {
          if (error instanceof RangeError) {
            return jsonResponse(
              { ok: false, message: "A transcrição do corte excede o limite permitido." },
              413,
            );
          }
          if (stage === "read" && (error instanceof DOMException && error.name === "AbortError")) {
            return new Response(null, { status: 499 });
          }
          if (stage === "provider") { const upstreamStatus = error instanceof GeminiHookSegmentProviderError ? error.status : 502; const safeStatus = [401, 403, 429, 503, 504].includes(upstreamStatus) ? upstreamStatus : 502;
            console.error("hook-segment Gemini provider failure", { status: upstreamStatus });
            return jsonResponse(
              { ok: false, message: "A IA não conseguiu achar o trecho gancho agora. Tente de novo." },
              safeStatus,
            );
          }
          console.error("hook-segment unexpected route failure", { stage });
          return jsonResponse(
            { ok: false, message: "Não foi possível achar o trecho gancho agora." },
            500,
          );
        }
      },
    },
  },
});
