import { describe, expect, it } from "vitest";

import { createMultimodalResultSchema } from "./multimodal-contract";

const validResult = {
  clips: [{
    title: "Momento marcante",
    hook: "Olha o que acontece!",
    start: 10,
    end: 35,
    score: 92,
    reason: "A fala e a reação visual acontecem juntas.",
    hashtags: ["#momento", "#video", "#destaque"],
    audioEvidence: [{ start: 12, end: 16, description: "A pessoa faz uma afirmação surpreendente." }],
    visualEvidence: [{ time: 15, description: "A pessoa aponta para a câmera e sorri." }],
  }],
};

describe("createMultimodalResultSchema", () => {
  it("accepts up to 24 distinct clips in one analysis", () => {
    const clips = Array.from({ length: 24 }, (_, index) => ({
      ...validResult.clips[0],
      start: index * 10,
      end: index * 10 + 10,
      audioEvidence: [{ start: index * 10 + 1, end: index * 10 + 2, description: "Fala audível." }],
      visualEvidence: [{ time: index * 10 + 2, description: "Cena visível." }],
    }));
    expect(createMultimodalResultSchema(240).safeParse({ clips }).success).toBe(true);
    expect(createMultimodalResultSchema(250).safeParse({ clips: [...clips, { ...clips[0], start: 240, end: 250, audioEvidence: [{ start: 241, end: 242, description: "Fala." }], visualEvidence: [{ time: 242, description: "Cena." }] }] }).success).toBe(false);
  });

  it("accepts audio and visual evidence aligned to the clip", () => {
    expect(createMultimodalResultSchema(60).safeParse(validResult).success).toBe(true);
  });

  it("rejects visual evidence outside the suggested clip", () => {
    const result = structuredClone(validResult);
    result.clips[0]!.visualEvidence[0]!.time = 40;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects audio evidence outside the suggested clip", () => {
    const result = structuredClone(validResult);
    result.clips[0]!.audioEvidence[0]!.end = 40;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects a clip that exceeds the source duration", () => {
    const result = structuredClone(validResult);
    result.clips[0]!.end = 70;
    result.clips[0]!.visualEvidence[0]!.time = 60;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects results without visual evidence", () => {
    const result = structuredClone(validResult);
    result.clips[0]!.visualEvidence = [];
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects invalid source duration", () => {
    expect(() => createMultimodalResultSchema(0)).toThrow(RangeError);
  });
});
