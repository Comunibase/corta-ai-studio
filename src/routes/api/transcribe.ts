import { createFileRoute } from "@tanstack/react-router";

import { readLimitedBody } from "@/lib/limited-body.server";
import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import { getValidTranscriptionFile } from "@/lib/transcription-upload.server";

// Keep well under the gateway's 25 MiB request cap.
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
const MAX_MULTIPART_BYTES = MAX_AUDIO_BYTES + 64 * 1024;

function jsonResponse(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({ "cache-control": "no-store" });
  for (const value of cookies) headers.append("set-cookie", value);
  return Response.json(body, { status, headers });
}

/** Erro em pt-BR simples, com código para o cliente agir sem texto cru. */
function errorResponse(message: string, status: number, code: string, extraHeaders: Record<string, string> = {}) {
  const headers = new Headers({ "cache-control": "no-store", ...extraHeaders });
  return Response.json({ error: { message }, code }, { status, headers });
}

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Enforce same-origin requests before validating the temporary private test session.
        if (!isSameOriginBrowserRequest(request)) {
          return errorResponse(
          "O servidor recusou o pedido por origem diferente. Abra o app pelo endereço oficial do preview e tente de novo; os trechos já transcritos estão salvos.",
          403,
          "origin_not_allowed",
        );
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
        const lovableApiKey = process.env["LOVABLE_API_KEY"]?.trim();
        const groqApiKey = process.env["GROQ_API_KEY"]?.trim();
        // No preview fora da Lovable, LOVABLE_API_KEY costuma não existir e o
        // servidor morria com "IA não configurada". Com GROQ_API_KEY no
        // ambiente do servidor, o fallback usa a Groq direto.
        const useGroqServer = !lovableApiKey && Boolean(groqApiKey);
        const apiKey = lovableApiKey || groqApiKey;
        if (!apiKey) {
          return errorResponse(
            "O servidor de transcrição não está configurado neste ambiente (falta a chave do servidor). Use a sua chave Groq ou conecte o motor local; os trechos já transcritos estão salvos e dá para continuar depois.",
            503,
            "server_not_configured",
          );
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
upstream.append("model", useGroqServer ? "whisper-large-v3-turbo" : TRANSCRIBE_MODEL);
upstream.append("file", file, "chunk.wav");
if (useGroqServer) {
  upstream.append("response_format", "verbose_json");
  upstream.append("language", "pt");
  upstream.append("temperature", "0");
} else {
  upstream.append("response_format", "json");
  upstream.append("stream", "true");
}

const runIdFetch = createLovableAiGatewayRunIdFetch(
  request.headers.get("X-Lovable-AIG-Run-ID") ?? undefined,
);
try {
  const upstreamUrl = useGroqServer
    ? "https://api.groq.com/openai/v1/audio/transcriptions"
    : AI_GATEWAY_BASE_URL + "/audio/transcriptions";
  const upstreamHeaders: Record<string, string> = { Authorization: "Bearer " + apiKey };
  if (!useGroqServer) upstreamHeaders["X-Lovable-AIG-SDK"] = "fetch";
  const res = useGroqServer
    ? await fetch(upstreamUrl, {
        method: "POST",
        headers: upstreamHeaders,
        body: upstream,
        signal: transcriptionSignal,
      })
    : await runIdFetch.fetch(upstreamUrl, {
        method: "POST",
        headers: upstreamHeaders,
        body: upstream,
        signal: transcriptionSignal,
      });
  if (!res.ok) {
    // Nunca repassa o corpo cru do provedor (org, inglês, detalhes).
    await res.body?.cancel().catch(() => undefined);
    const retryHeaders: Record<string, string> = {};
    const retryAfter = res.headers.get("retry-after");
    const resetRequests = res.headers.get("x-ratelimit-reset-requests");
    if (retryAfter) retryHeaders["retry-after"] = retryAfter;
    if (resetRequests) retryHeaders["x-ratelimit-reset-requests"] = resetRequests;
    if (res.status === 429) {
      return errorResponse(
        "O servidor de transcrição atingiu o limite de pedidos. Aguarde um pouco e continue de onde parou; os trechos já transcritos estão salvos.",
        429,
        "rate_limited",
        retryHeaders,
      );
    }
    if (res.status === 401 || res.status === 403) {
      return errorResponse(
        "A chave do servidor de transcrição foi recusada neste ambiente. Use a sua chave Groq ou conecte o motor local; os trechos já transcritos estão salvos.",
        502,
        "server_auth",
      );
    }
    if (res.status === 402) {
      return errorResponse(
        "Os créditos do servidor de transcrição acabaram. Use a sua chave Groq ou conecte o motor local; os trechos já transcritos estão salvos.",
        402,
        "server_credits",
      );
    }
    return errorResponse(
      "O servidor de transcrição falhou neste ambiente. Tente pela sua chave Groq ou pelo motor local; os trechos já transcritos estão salvos e dá para continuar depois.",
      502,
      "server_upstream",
    );
  }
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
