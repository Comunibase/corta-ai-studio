import { afterEach, describe, expect, it, vi } from "vitest";


const authState = vi.hoisted(() => ({ allowed: true }));
const providerState = vi.hoisted(() => ({ transcribe: vi.fn(), createResponsesProvider: vi.fn(), generateText: vi.fn(), youtube: vi.fn(), geminiClips: vi.fn() }));
const uploadState = vi.hoisted(() => ({ allowValidFile: false }));

vi.mock("@/lib/private-test-session.server", () => ({
  hasValidPrivateTestSession: vi.fn(async () => authState.allowed),
}));

vi.mock("@/lib/transcription-upload.server", () => ({
  getValidTranscriptionFile: vi.fn(async () => uploadState.allowValidFile
    ? new File(["synthetic audio"], "chunk.wav", { type: "audio/wav" })
    : null),
}));

vi.mock("@/lib/ai-gateway.server", () => ({
  AI_GATEWAY_BASE_URL: "https://gateway.invalid",
  TRANSCRIBE_MODEL: "test-transcription-model",
  CHAT_MODEL: "test-chat-model",
  createLovableAiGatewayRunIdFetch: vi.fn(() => ({
    fetch: providerState.transcribe,
  })),
  createResponsesProvider: providerState.createResponsesProvider,
  describeAiError: vi.fn(() => ({ status: 502, message: "Falha simulada." })),
}));

vi.mock("ai", () => ({
  generateText: providerState.generateText,
  Output: { object: vi.fn(({ schema }) => schema) },
}));

vi.mock("@/lib/gemini-clip-selection.server", () => ({
  selectClipsWithGemini: providerState.geminiClips,
  GeminiClipSelectionProviderError: class GeminiClipSelectionProviderError extends Error {
    constructor(readonly status: number) {
      super("Gemini clip selection error");
    }
  },
}));

vi.mock("@/lib/gemini-youtube.server", () => ({
  analyzeYouTubeWithGeminiPilot: providerState.youtube,
  GeminiProviderError: class GeminiProviderError extends Error {
    constructor(readonly status: number) {
      super("Gemini provider error");
    }
  },
}));

import { Route as TranscribeRoute } from "@/routes/api/transcribe";
import { Route as FindClipsRoute } from "@/routes/api/find-clips";
import { Route as YouTubeRoute } from "@/routes/api/youtube-analysis";

type PostRoute = {
  options: {
    server: {
      handlers: {
        POST: (context: { request: Request }) => Promise<Response>;
      };
    };
  };
};

function postHandler(route: unknown) {
  return (route as PostRoute).options.server.handlers.POST;
}

const transcribe = postHandler(TranscribeRoute);
const findClips = postHandler(FindClipsRoute);
const youtubeAnalysis = postHandler(YouTubeRoute);

function request(path: string, body: BodyInit, contentType: string) {
  // Use explicit bytes for JSON strings so the test exercises the same bounded
  // byte-stream path as browser uploads, independent of runtime string streams.
  const requestBody = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return new Request(`https://studio.example${path}`, {
    method: "POST",
    headers: {
      origin: "https://studio.example",
      "sec-fetch-site": "same-origin",
      "content-type": contentType,
    },
    body: requestBody,
  });
}

function context(req: Request) {
  return { request: req };
}

afterEach(() => {
  authState.allowed = true;
  uploadState.allowValidFile = false;
  providerState.transcribe.mockReset();
  providerState.createResponsesProvider.mockReset();
  providerState.generateText.mockReset();
  providerState.youtube.mockReset();
  providerState.geminiClips.mockReset();
  delete process.env["LOVABLE_API_KEY"];
  delete process.env["GEMINI_API_KEY"];
});

describe("AI HTTP route handlers", () => {
  it("blocks all three AI endpoints before provider work when the private operator session is missing", async () => {
    authState.allowed = false;
    const responses = await Promise.all([
      transcribe(context(request("/api/transcribe", "x", "multipart/form-data; boundary=test"))),
      findClips(context(request("/api/find-clips", "{}", "application/json"))),
      youtubeAnalysis(context(request("/api/youtube-analysis", "{}", "application/json"))),
    ]);

    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
    expect(providerState.transcribe).not.toHaveBeenCalled();
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
    expect(providerState.youtube).not.toHaveBeenCalled();
    expect(providerState.geminiClips).not.toHaveBeenCalled();
  });

  it("rejects cross-origin requests on all three AI endpoints before authentication or provider work", async () => {
    const requests = [
      new Request("https://studio.example/api/transcribe", {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "sec-fetch-site": "same-origin",
          "content-type": "multipart/form-data; boundary=test",
        },
        body: "--test--",
      }),
      new Request("https://studio.example/api/find-clips", {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: "{}",
      }),
      new Request("https://studio.example/api/youtube-analysis", {
        method: "POST",
        headers: {
          origin: "https://attacker.example",
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
        },
        body: "{}",
      }),
    ];

    const responses = await Promise.all([
      transcribe(context(requests[0])),
      findClips(context(requests[1])),
      youtubeAnalysis(context(requests[2])),
    ]);

    expect(responses.map((response) => response.status)).toEqual([403, 403, 403]);
    expect(providerState.transcribe).not.toHaveBeenCalled();
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
    expect(providerState.youtube).not.toHaveBeenCalled();
  });

  it("rejects oversized YouTube JSON while streaming, even without Content-Length", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    const body = JSON.stringify({ url: "https://www.youtube.com/watch?v=abcdefghijk", padding: "x".repeat(9_000) });
    const response = await youtubeAnalysis(context(
      request("/api/youtube-analysis", body, "application/json"),
    ));

    expect(response.headers.get("content-length")).toBeNull();
    expect(response.status).toBe(413);
    expect(providerState.youtube).not.toHaveBeenCalled();
  });

  it("rejects oversized transcription multipart bodies while streaming without Content-Length", async () => {
    process.env["LOVABLE_API_KEY"] = "test-only-key";
    const oversizedBody = new Uint8Array(8 * 1024 * 1024 + 64 * 1024 + 1);
    const req = request(
      "/api/transcribe",
      oversizedBody,
      "multipart/form-data; boundary=test",
    );

    expect(req.headers.get("content-length")).toBeNull();
    const response = await transcribe(context(req));

    expect(response.status).toBe(413);
    expect(providerState.transcribe).not.toHaveBeenCalled();
  });

  it("rejects oversized clip-selection JSON while streaming without Content-Length", async () => {
    const oversizedBody = new Uint8Array(6 * 1024 * 1024 + 1);
    const req = request("/api/find-clips", oversizedBody, "application/json");

    expect(req.headers.get("content-length")).toBeNull();
    const response = await findClips(context(req));

    expect(response.status).toBe(413);
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
  });

  it("returns 499 for client-cancelled requests before invoking AI providers", async () => {
    process.env["LOVABLE_API_KEY"] = "test-only-key";
    process.env["GEMINI_API_KEY"] = "test-only-key";

    const makeCancelledRequest = (path: string, body: BodyInit, contentType: string) => {
      const controller = new AbortController();
      const req = new Request(`https://studio.example${path}`, {
        method: "POST",
        headers: {
          origin: "https://studio.example",
          "sec-fetch-site": "same-origin",
          "content-type": contentType,
        },
        body,
        signal: controller.signal,
      });
      controller.abort();
      return req;
    };

    const responses = await Promise.all([
      transcribe(context(makeCancelledRequest(
        "/api/transcribe",
        new Uint8Array([1, 2, 3]),
        "multipart/form-data; boundary=test",
      ))),
      findClips(context(makeCancelledRequest("/api/find-clips", "{}", "application/json"))),
      youtubeAnalysis(context(makeCancelledRequest("/api/youtube-analysis", "{}", "application/json"))),
    ]);

    expect(responses.map((response) => response.status)).toEqual([499, 499, 499]);
    expect(providerState.transcribe).not.toHaveBeenCalled();
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
    expect(providerState.youtube).not.toHaveBeenCalled();
  });

  it("rejects malformed YouTube JSON without calling Gemini", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    const response = await youtubeAnalysis(context(
      request("/api/youtube-analysis", "{", "application/json"),
    ));

    expect(response.status).toBe(400);
    expect(providerState.youtube).not.toHaveBeenCalled();
  });

  it("rejects YouTube analysis without explicit public-video and free-tier consent", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    const response = await youtubeAnalysis(context(request(
      "/api/youtube-analysis",
      JSON.stringify({
        url: "https://www.youtube.com/watch?v=abcdefghijk",
        consent: { acceptedFreeTierDataUse: false, videoVisibility: "public" },
      }),
      "application/json",
    )));

    expect(response.status).toBe(400);
    expect(providerState.youtube).not.toHaveBeenCalled();
  });

  it("rejects invalid clip-selection input without calling the AI gateway", async () => {
    process.env["LOVABLE_API_KEY"] = "test-only-key";
    const response = await findClips(context(request("/api/find-clips", "{}", "application/json")));

    expect(response.status).toBe(400);
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
  });

  it("rejects malformed multipart transcription without calling the transcription provider", async () => {
    process.env["LOVABLE_API_KEY"] = "test-only-key";
    const form = new FormData();
    form.append("file", "not-a-WAV-file");
    const req = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: {
        origin: "https://studio.example",
        "sec-fetch-site": "same-origin",
      },
      body: form,
    });

    const response = await transcribe(context(req));

    expect(response.status).toBe(400);
    expect(providerState.transcribe).not.toHaveBeenCalled();
  });

  it("does not expose provider error messages or credentials from clip selection", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    providerState.geminiClips.mockRejectedValue(new Error("Bearer super-secret-token api_key=private-key"));
    const response = await findClips(context(request(
      "/api/find-clips",
      JSON.stringify({
        duration: 60,
        segments: [{ start: 0, end: 15, text: "fala de teste com contexto suficiente para selecionar um corte." }],
        minClipSeconds: 10,
        maxClipSeconds: 30,
        maxClips: 2,
        consent: { acceptedFreeTierDataUse: true, videoVisibility: "test" },
      }),
      "application/json",
    )));
    const body = await response.text();

    expect(response.status, body).toBe(502);
    expect(body).not.toContain("super-secret-token");
    expect(body).not.toContain("private-key");
    expect(body).not.toContain("Bearer");
    expect(body).not.toContain("detail");
    expect(body).toContain("Falha ao selecionar os cortes.");
  });

  it("does not expose provider exception messages or credentials from YouTube analysis", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    providerState.youtube.mockRejectedValue(new Error("Bearer youtube-secret api_key=private-key"));
    const response = await youtubeAnalysis(context(request(
      "/api/youtube-analysis",
      JSON.stringify({
        url: "https://youtu.be/abcdefghijk",
        duration: 60,
        consent: { acceptedFreeTierDataUse: true, videoVisibility: "public" },
      }),
      "application/json",
    )));
    const body = await response.text();

    expect(response.status, body).toBe(502);
    expect(body).not.toContain("youtube-secret");
    expect(body).not.toContain("private-key");
    expect(body).not.toContain("Bearer");
    expect(body).toContain("Não foi possível analisar o vídeo.");
  });

  it("requires explicit Gemini free-tier consent before selection", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    const response = await findClips(context(request(
      "/api/find-clips",
      JSON.stringify({
        duration: 60,
        segments: [{ start: 0, end: 15, text: "fala de teste." }],
        minClipSeconds: 10,
        maxClipSeconds: 30,
        maxClips: 2,
      }),
      "application/json",
    )));
    expect(response.status).toBe(400);
    expect(providerState.geminiClips).not.toHaveBeenCalled();
  });

  it("routes valid clip selection to Gemini without requiring Lovable credits", async () => {
    process.env["GEMINI_API_KEY"] = "test-only-key";
    providerState.geminiClips.mockResolvedValue({
      clips: [{
        title: "Corte de teste",
        hook: "Uma fala forte",
        start: 0,
        end: 15,
        score: 90,
        reason: "Tem começo e conclusão.",
        hashtags: ["#video", "#cortes", "#shorts"],
      }],
    });
    const response = await findClips(context(request(
      "/api/find-clips",
      JSON.stringify({
        duration: 60,
        segments: [{ start: 0, end: 15, text: "fala de teste com contexto suficiente." }],
        minClipSeconds: 10,
        maxClipSeconds: 30,
        maxClips: 2,
        consent: { acceptedFreeTierDataUse: true, videoVisibility: "test" },
      }),
      "application/json",
    )));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ ok: true, clips: [{ title: "Corte de teste" }] });
    expect(providerState.geminiClips).toHaveBeenCalledOnce();
    expect(providerState.createResponsesProvider).not.toHaveBeenCalled();
    expect(providerState.generateText).not.toHaveBeenCalled();
  });


  it("does not cache successful transcription streams or server errors", async () => {
    uploadState.allowValidFile = true;
    process.env["LOVABLE_API_KEY"] = "test-only-key";
    const transcriptionRequest = () => {
      const boundary = "corta-test-boundary";
      const wav = new Uint8Array(46);
      const view = new DataView(wav.buffer);
      const write = (offset: number, value: string) => {
        for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
      };
      write(0, "RIFF");
      view.setUint32(4, wav.length - 8, true);
      write(8, "WAVE");
      write(12, "fmt ");
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, 1, true);
      view.setUint32(24, 16_000, true);
      view.setUint32(28, 32_000, true);
      view.setUint16(32, 2, true);
      view.setUint16(34, 16, true);
      write(36, "data");
      view.setUint32(40, 2, true);

      const encoder = new TextEncoder();
      const prefix = encoder.encode(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="chunk.wav"\r\nContent-Type: audio/wav\r\n\r\n`);
      const suffix = encoder.encode(`\r\n--${boundary}--\r\n`);
      const body = new Uint8Array(prefix.length + wav.length + suffix.length);
      body.set(prefix);
      body.set(wav, prefix.length);
      body.set(suffix, prefix.length + wav.length);

      return context(new Request("https://studio.example/api/transcribe", {
        method: "POST",
        headers: {
          origin: "https://studio.example",
          "sec-fetch-site": "same-origin",
          "content-type": `multipart/form-data; boundary=${boundary}`,
        },
        body,
      }));
    };

    providerState.transcribe.mockResolvedValueOnce(new Response("fala transcrita", {
      status: 200,
      headers: { "content-type": "text/plain" },
    }));
    const success = await transcribe(transcriptionRequest());

    expect(success.status).toBe(200);
    expect(success.headers.get("cache-control")).toBe("no-store, no-transform");
    await expect(success.text()).resolves.toBe("fala transcrita");

    providerState.transcribe.mockRejectedValueOnce(new Error("Bearer provider-secret api_key=private"));
    const failure = await transcribe(transcriptionRequest());
    const failureBody = await failure.text();

    expect(failure.status).toBe(502);
    expect(failure.headers.get("cache-control")).toBe("no-store");
    expect(failureBody).toContain("Falha ao transcrever o áudio.");
    expect(failureBody).not.toContain("provider-secret");
    expect(failureBody).not.toContain("private");
  });

  it("returns stable no-store JSON headers for authentication failures", async () => {
    authState.allowed = false;
    const response = await findClips(context(request("/api/find-clips", "{}", "application/json")));

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toMatchObject({ ok: false });
  });
});
