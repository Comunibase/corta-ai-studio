import { describe, expect, it } from "vitest";

import {
  findClipsInputSchema,
  findClipsOutputSchema,
  MAX_CLIP_OUTPUT_TOKENS,
  MAX_CLIP_AI_RETRIES,
} from "./clips.functions";

function makeRequest(overrides: Record<string, unknown> = {}) {
  return {
    duration: 1800,
    goal: "Momentos engraçados",
    segments: [{ start: 0, end: 15, text: "Um trecho de fala." }],
    ...overrides,
  };
}

describe("find clips request limits", () => {
  it("accepts the product maximum duration of 30 minutes", () => {
    expect(findClipsInputSchema.safeParse(makeRequest()).success).toBe(true);
  });

  it("rejects durations below the minimum possible clip length", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({
      duration: 9.99,
      segments: [{ start: 0, end: 9.99, text: "Vídeo muito curto" }],
    })).success).toBe(false);
    expect(findClipsInputSchema.safeParse(makeRequest({
      duration: 10,
      segments: [{ start: 0, end: 10, text: "Duração mínima" }],
    })).success).toBe(true);
  });

  it("rejects durations beyond the 30-minute product limit", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({ duration: 1800.01 })).success).toBe(false);
    expect(findClipsInputSchema.safeParse(makeRequest({ duration: 3600 })).success).toBe(false);
  });

  it("rejects transcript segments outside the source duration", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({
      segments: [{ start: 1799, end: 1802, text: "Fora do vídeo" }],
    })).success).toBe(false);
  });

  it("rejects too many segments and oversized aggregate transcripts", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({
      segments: Array.from({ length: 401 }, (_, index) => ({ start: index, end: index + 0.5, text: "x" })),
    })).success).toBe(false);
    expect(findClipsInputSchema.safeParse(makeRequest({
      segments: Array.from({ length: 31 }, (_, index) => ({
        start: index * 10,
        end: index * 10 + 5,
        text: "x".repeat(4000),
      })),
    })).success).toBe(false);
  });

  it("rejects reversed, invalid or out-of-order segment times", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({
      segments: [{ start: 12, end: 10, text: "Tempo invertido" }],
    })).success).toBe(false);
    expect(findClipsInputSchema.safeParse(makeRequest({
      segments: [
        { start: 12, end: 15, text: "Segundo trecho" },
        { start: 8, end: 11, text: "Primeiro trecho fora de ordem" },
      ],
    })).success).toBe(false);
  });

  it("accepts at most eight generated clips", () => {
    const clip = {
      title: "Título",
      hook: "Gancho",
      start: 0,
      end: 15,
      score: 90,
      reason: "Trecho independente",
      hashtags: ["#video", "#cortes", "#shorts"],
    };
    expect(findClipsOutputSchema.safeParse({ clips: Array.from({ length: 8 }, () => clip) }).success).toBe(true);
    expect(findClipsOutputSchema.safeParse({ clips: Array.from({ length: 9 }, () => clip) }).success).toBe(false);
  });

  it("caps the optional creator goal", () => {
    expect(findClipsInputSchema.safeParse(makeRequest({ goal: "x".repeat(301) })).success).toBe(false);
  });
});

describe("AI usage guardrails", () => {
  it("caps generated output and disables automatic retries to avoid duplicate charges", () => {
    expect(MAX_CLIP_OUTPUT_TOKENS).toBe(2_500);
    expect(MAX_CLIP_AI_RETRIES).toBe(0);
  });
});
