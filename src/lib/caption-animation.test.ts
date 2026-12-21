import { describe, expect, it } from "vitest";
import { getActiveCaptionWordIndex, getCaptionPopScale } from "./caption-animation";

describe("caption animation timing", () => {
  const words = [{ word: "Olá", start: 1, end: 1.4 }, { word: "mundo", start: 1.4, end: 2 }];
  it("identifies the active word and returns -1 outside timed words", () => {
    expect(getActiveCaptionWordIndex(words, 1.2)).toBe(0);
    expect(getActiveCaptionWordIndex(words, 1.4)).toBe(1);
    expect(getActiveCaptionWordIndex(words, 2)).toBe(-1);
  });
  it("animates pop captions from 88% to full size over 180 ms", () => {
    expect(getCaptionPopScale(1, 1)).toBeCloseTo(0.88);
    expect(getCaptionPopScale(1, 1.09)).toBeCloseTo(0.94);
    expect(getCaptionPopScale(1, 1.18)).toBe(1);
    expect(getCaptionPopScale(Number.NaN, 1)).toBe(1);
  });
});
