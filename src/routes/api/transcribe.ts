import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { hasValidPrivateTestSession } from "@/lib/private-test-session.server";
import { getValidTranscriptionFile } from "@/lib/transcription-upload.server";

// Keep well under the gateway's 25 MiB request cap.
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Enforce same-origin requests before validating the temporary private test session.
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: { message: "Origem da solicitação não permitida." } }, 403);
        }

        if (!await hasValidPrivateTestSession(request)) {
          return jsonResponse({ error: { message: "Libere o acesso privado de testes antes de transcrever vídeos." } }, 401);
        }

        const contentType = request.headers.get("content-type") ?? "";
        if (!contentType.toLowerCase().startsWith("multipart/form-data;")) {
          return jsonResponse({ error: { message: "Envie o áudio em formato multipart/form-data." } }, 415);
        }

        const contentLength = request.headers.get("content-length");
        const declared = contentLength === null ? 0 : Number(contentLength);
        if (contentLength !== null && (!/^\d+$/.test(contentLength) || !Number.isSafeInteger(declared))) {
          return jsonResponse({ error: { message: "Tamanho do envio inválido." } }, 400);
        }
        if (declared > MAX_AUDIO_BYTES + 64 * 1024) {
          return jsonResponse({ error: { message: "Trecho de áudio grande demais." } }, 413);
        }

        const { AI_GATEWAY_BASE_URL, TRANSCRIBE_MODEL, createLovableAiGatewayRunIdFetch } = await import(
          "@/lib/ai-gateway.server"
        );
        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return jsonResponse({ error: { message: "IA não configurada." } }, 500);
        }

        const transcriptionSignal = AbortSignal.any([request.signal, AbortSignal.timeout(120_000)]);
        let form: FormData;
        try {
          // Enforce the limit while reading the stream, including requests without
          // Content-Length or with a misleading declared size.
          const body = await readLimitedBody(request.body, MAX_MULTIPART_BYTES, transcriptionSignal);
          // Rebuild only the multipart parser input. Some server runtimes expose
          // request.headers through a Headers-like adapter that is not iterable,
          // so passing it directly into Request() throws "headers is not iterable".
          // Preserve the original boundary-bearing Content-Type explicitly.
          const responseBytes = new Uint8Array(body.byteLength);
          responseBytes.set(body);
          const multipartResponse = new Response(responseBytes.buffer, {
            headers: { "content-type": contentType },
          });
          form = await multipartResponse.formData();
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (transcriptionSignal.aborted) {
            return jsonResponse({ error: { message: "O envio excedeu o tempo limite. Tente novamente." } }, 504);
          }
          if (error instanceof RangeError) {
            return jsonResponse({ error: { message: "Envio maior que o limite permitido." } }, 413);
          }
          return jsonResponse({ error: { message: "Envio inválido." } }, 400);
        }
        const file = await getValidTranscriptionFile(form, MAX_AUDIO_BYTES);
        if (!file) {
          return jsonResponse({ error: { message: "Envie somente um arquivo WAV válido no campo file." } }, 400);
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
            signal: transcriptionSignal,
          });
          const headers = new Headers({
            "content-type": res.headers.get("content-type") ?? "application/json",
            "cache-control": "no-store, no-transform",
          });
          res.headers.forEach((value, name) => {
            if (name.toLowerCase().startsWith("x-lovable-aig-")) headers.set(name, value);
          });
          return new Response(res.body, { status: res.status, headers });
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (transcriptionSignal.aborted) {
            return jsonResponse({ error: { message: "A transcrição excedeu o tempo limite. Tente novamente." } }, 504);
          }
          console.error("transcribe failed");
          return jsonResponse({ error: { message: "Falha ao transcrever o áudio." } }, 502);
        }
      },
    },
  },
});
