import { createFileRoute } from "@tanstack/react-router";

// Keep well under the gateway's 25 MiB request cap.
const MAX_AUDIO_BYTES = 8 * 1024 * 1024;

export const Route = createFileRoute("/api/transcribe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const declared = Number(request.headers.get("content-length") ?? "0");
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
          form = await request.formData();
        } catch {
          return Response.json({ error: { message: "Envio inválido." } }, { status: 400 });
        }
        const file = form.get("file");
        if (!(file instanceof File) || file.size === 0 || file.size > MAX_AUDIO_BYTES) {
          return Response.json({ error: { message: "Trecho de áudio inválido." } }, { status: 400 });
        }
        if (!file.type.startsWith("audio/")) {
          return Response.json({ error: { message: "Formato de áudio inesperado." } }, { status: 400 });
        }

        const upstream = new FormData();
        upstream.append("model", TRANSCRIBE_MODEL);
        upstream.append("file", file, file.name || "chunk.wav");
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
