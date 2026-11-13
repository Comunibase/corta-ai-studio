import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { authenticateSupabaseRequest } from "@/lib/supabase-auth.server";
import { getValidTranscriptionFile } from "@/lib/transcription-upload.server";

// Keep well under the gateway's 25 MiB request cap.
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // This is only a CSRF defense; real session authentication is still required.
        if (!isSameOriginBrowserRequest(request)) {
          return Response.json({ error: { message: "Origem da solicitação não permitida." } }, { status: 403 });
        }

        const auth = await authenticateSupabaseRequest(request);
        if (!auth.user) {
          const headers = new Headers({ "cache-control": "no-store" });
          for (const value of auth.setCookies) headers.append("set-cookie", value);
          return Response.json({ error: { message: "Entre na sua conta para transcrever vídeos." } }, { status: 401, headers });
        }

        const contentType = request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
          return Response.json({ error: { message: "Envie o áudio em formato multipart/form-data." } }, { status: 415 });
        }

        const contentLength = request.headers.get("content-length");
        const declared = contentLength === null ? 0 : Number(contentLength);
        if (contentLength !== null && (!/^\d+$/.test(contentLength) || !Number.isSafeInteger(declared))) {
          return Response.json({ error: { message: "Tamanho do envio inválido." } }, { status: 400 });
        }
        if (declared > MAX_AUDIO_BYTES + 64 * 1024) {
          return Response.json({ error: { message: "Trecho de áudio grande demais." } }, { status: 413 });
        }

        const { AI_GATEWAY_BASE_URL, TRANSCRIBE_MODEL, createLovableAiGatewayRunIdFetch } = await import(
          "@/lib/ai-gateway.server"
        );
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return Response.json({ error: { message: "IA não configurada." } }, { status: 500 });
        }

        let form: FormData;
        try {
          // Enforce the limit while reading the stream, including requests without
          // Content-Length or with a misleading declared size.
          const body = await readLimitedBody(request.body, MAX_MULTIPART_BYTES, request.signal);
          const boundedRequest = new Request(request.url, {
            method: "POST",
            headers: request.headers,
            body,
            signal: request.signal,
          });
          form = await boundedRequest.formData();
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof RangeError) {
            return Response.json({ error: { message: "Envio maior que o limite permitido." } }, { status: 413 });
          }
          return Response.json({ error: { message: "Envio inválido." } }, { status: 400 });
        }
        const file = await getValidTranscriptionFile(form, MAX_AUDIO_BYTES);
        if (!file) {
          return Response.json({ error: { message: "Envie somente um arquivo WAV válido no campo file." } }, { status: 400 });
        }

        const upstream = new FormData();
        upstream.append("model", TRANSCRIBE_MODEL);
        upstream.append("file", file, "chunk.wav");
        upstream.append("response_format", "json");
        upstream.append("stream", "true");

        const runIdFetch = createLovableAiGatewayRunIdFetch(
          request.headers.get("X-Lovable-AIG-Run-ID") ?? undefined,
        );
        try {
          const res = await runIdFetch.fetch(`${AI_GATEWAY_BASE_URL}/audio/transcriptions`, {
            method: "POST",
            headers: { Authorization: `Bearer ${apiKey}`, "X-Lovable-AIG-SDK": "fetch" },
            body: upstream,
            signal: request.signal,
          });
          const headers = new Headers({
            "content-type": res.headers.get("content-type") ?? "application/json",
            "cache-control": "no-cache, no-transform",
          });
          res.headers.forEach((value, name) => {
            if (name.toLowerCase().startsWith("x-lovable-aig-")) headers.set(name, value);
          });
          for (const value of auth.setCookies) headers.append("set-cookie", value);
          return new Response(res.body, { status: res.status, headers });
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          console.error("transcribe failed", error);
          return Response.json({ error: { message: "Falha ao transcrever o áudio." } }, { status: 502 });
        }
      },
    },
  },
});
