import { describe, expect, it } from "vitest";

import { DEFAULT_CLIP_FRAMING_MODE, DEFAULT_CLIP_ORIENTATION, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, captionAt, normalizeClips, timeWords } from "@/lib/clips";

const base = { title: "t", hook: "h", reason: "r", hashtags: ["viral"], score: 50 };

describe("normalizeClips", () => {
  it("caps clips longer than the maximum length", () => {
    const c = normalizeClips([{ ...base, start: 0, end: 300 }], 600)[0]!;
    expect(c.end - c.start).toBe(MAX_CLIP_SECONDS);
  });

  it("extends clips shorter than the minimum length", () => {
    const c = normalizeClips([{ ...base, start: 100, end: 102 }], 600)[0]!;
    expect(c.end - c.start).toBe(MIN_CLIP_SECONDS);
  });

  it("keeps clips inside the video", () => {
    const c = normalizeClips([{ ...base, start: 590, end: 700 }], 600)[0]!;
    expect(c.end).toBe(600);
  });

  it("keeps the explicit composition mode while legacy clips use full composition by default", () => {
    const c = normalizeClips([{ ...base, start: 0, end: 30, framingMode: "focus" }], 600)[0]!;
    expect(c.framingMode).toBe("focus");
    expect(DEFAULT_CLIP_FRAMING_MODE).toBe("full");
    expect(DEFAULT_CLIP_ORIENTATION).toBe("vertical");
  });

  it("keeps the higher-scoring clip when two overlap heavily", () => {
    const out = normalizeClips(
      [
        { ...base, start: 0, end: 30, score: 40 },
        { ...base, start: 5, end: 32, score: 90 },
        { ...base, start: 100, end: 130, score: 70 },
      ],
      600,
    );
    expect(out.map((c) => c.score)).toEqual([90, 70]);
  });
});

describe("captions", () => {
  it("shows the word group spoken at a time", () => {
    const words = timeWords([{ start: 0, end: 6, text: "um dois três quatro cinco seis" }]);
    expect(captionAt(words, 0.1)).toBe("um dois três");
    expect(captionAt(words, 5.9)).toBe("quatro cinco seis");
  });
});
