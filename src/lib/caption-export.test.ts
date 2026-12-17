import { describe, expect, it } from "vitest";
import { captionsToSrt } from "./caption-export";

describe("SRT caption export", () => {
  it("converts source timestamps to clip-relative SRT timestamps", () => {
    expect(captionsToSrt([{ start: 12.25, end: 14.5, text: "Olá mundo" }], 10, 20))
      .toBe("1\n00:00:02,250 --> 00:00:04,500\nOlá mundo\n");
  });

  it("clips cues to the selected range and renumbers remaining entries", () => {
    expect(captionsToSrt([
      { start: 5, end: 11, text: "Primeira" },
      { start: 11, end: 13, text: "Segunda" },
      { start: 19, end: 22, text: "Terceira" },
    ], 10, 20)).toBe("1\n00:00:00,000 --> 00:00:01,000\nPrimeira\n\n2\n00:00:01,000 --> 00:00:03,000\nSegunda\n\n3\n00:00:09,000 --> 00:00:10,000\nTerceira\n");
  });

  it("supports multi-line text and hour-long timestamps", () => {
    expect(captionsToSrt([{ start: 3600, end: 3601, text: "Linha 1\nLinha 2" }], 0, 4000))
      .toBe("1\n01:00:00,000 --> 01:00:01,000\nLinha 1\nLinha 2\n");
  });

  it("returns an empty string for invalid ranges or no overlapping captions", () => {
    expect(captionsToSrt([{ start: 1, end: 2, text: "Fora" }], 3, 2)).toBe("");
    expect(captionsToSrt([{ start: 1, end: 2, text: "Fora" }], 3, 4)).toBe("");
  });
});
