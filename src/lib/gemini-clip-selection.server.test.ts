import { describe, expect, it, vi } from "vitest";

import {
  buildGeminiClipSelectionBody,
  GEMINI_CLIP_SELECTION_MODEL,
  selectClipsWithGemini,
  GeminiClipSelectionProviderError,
} from "./gemini-clip-selection.server";
import { findClipsInputSchema } from "./clips.functions";

const consent = { acceptedFreeTierDataUse: true as const, videoVisibility: "test" as const };
const input = findClipsInputSchema.parse({
  duration: 60,
  segments: [{ start: 0, end: 20, text: "Uma fala de teste." }],
  minClipSeconds: 10,
  maxClipSeconds: 30,
  maxClips: 2,
  visualEvidence: [{ time: 12, imageData: "data:image/jpeg;base64,ZmFrZQ==" }],
});
const validOutput = {
  clips: [{
    title: "Momento marcante",
    hook: "Olha o que aconteceu",
    start: 5,
    end: 20,
    score: 90,
    reason: "A ideia tem começo e conclusão.",
    hashtags: ["#video", "#cortes", "#shorts"],
    cropKeyframes: [{ at: 12, x: 62 }],
  }],
};

describe("Gemini clip selection adapter", () => {
  it("builds a GenerateContent request with transcript, timestamped JPEG and JSON output", () => {
    const body = buildGeminiClipSelectionBody(input, consent);
    expect(GEMINI_CLIP_SELECTION_MODEL).toBe("gemini-3.5-flash-lite");
    expect(body.contents[0]?.parts).toEqual(expect.arrayContaining([
      { text: expect.stringContaining("Transcrição") },
      { text: "Quadro do vídeo em 12.0 segundos:" },
      { inlineData: { mimeType: "image/jpeg", data: "ZmFrZQ==" } },
    ]));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(body)).not.toContain("data:image/jpeg;base64");
  });

  it("requires explicit free-tier consent for test media", () => {
    expect(() => buildGeminiClipSelectionBody(input, {
      acceptedFreeTierDataUse: false,
      videoVisibility: "test",
    } as never)).toThrow();
    expect(() => buildGeminiClipSelectionBody(input, {
      acceptedFreeTierDataUse: true,
      videoVisibility: "public",
    } as never)).toThrow();
  });

  it("rejects invalid and oversized frame payloads before provider work", () => {
    expect(() => buildGeminiClipSelectionBody({
      ...input,
      visualEvidence: [{ time: 1, imageData: "data:image/png;base64,ZmFrZQ==" }],
    }, consent)).toThrow();
    expect(() => buildGeminiClipSelectionBody({
      ...input,
      visualEvidence: Array.from({ length: 24 }, (_, index) => ({
        time: index,
        imageData: "data:image/jpeg;base64," + "A".repeat(400_000),
      })),
    }, consent)).toThrow(/limite/);
  });

  it("calls Gemini and validates the returned clip schema", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(validOutput) }] } }],
    }), { status: 200 }));
    const result = await selectClipsWithGemini(input, consent, "test-key", fetcher);
    expect(result).toEqual(validOutput);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain(`/models/${GEMINI_CLIP_SELECTION_MODEL}:generateContent`);
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-key");
  });

  it("preserves the upstream HTTP status without exposing provider body", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("private API detail", { status: 400 }));
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher))
      .rejects.toBeInstanceOf(GeminiClipSelectionProviderError);
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher))
      .rejects.toThrow("Gemini retornou HTTP 400");
  });

  it("does not call the provider without a server API key", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(selectClipsWithGemini(input, consent, " ", fetcher))
      .rejects.toThrow(/Chave do Gemini não configurada/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("forwards cancellation to the provider", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(validOutput) }] } }],
    }), { status: 200 }));
    await selectClipsWithGemini(input, consent, "test-key", fetcher, controller.signal);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBe(controller.signal);
  });
});
