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
  it("accepts audio and visual evidence aligned to the clip", () => {
    expect(createMultimodalResultSchema(60).safeParse(validResult).success).toBe(true);
  });

  it("rejects visual evidence outside the suggested clip", () => {
    const result = structuredClone(validResult);
    const evidence = result.clips[0]?.visualEvidence[0];
    if (!evidence) throw new Error("Missing visual fixture");
    evidence.time = 40;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects audio evidence outside the suggested clip", () => {
    const result = structuredClone(validResult);
    const evidence = result.clips[0]?.audioEvidence[0];
    if (!evidence) throw new Error("Missing audio fixture");
    evidence.end = 40;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects a clip that exceeds the source duration", () => {
    const result = structuredClone(validResult);
    const clip = result.clips[0];
    const evidence = clip?.visualEvidence[0];
    if (!clip || !evidence) throw new Error("Missing clip fixture");
    clip.end = 70;
    evidence.time = 60;
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects results without visual evidence", () => {
    const result = structuredClone(validResult);
    const clip = result.clips[0];
    if (!clip) throw new Error("Missing clip fixture");
    clip.visualEvidence = [];
    expect(createMultimodalResultSchema(60).safeParse(result).success).toBe(false);
  });

  it("rejects invalid source duration", () => {
    expect(() => createMultimodalResultSchema(0)).toThrow(RangeError);
  });
});
