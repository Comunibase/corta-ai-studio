import { describe, expect, it } from "vitest";
import { getCropXAtTime, validateCropKeyframes } from "./crop-edit";

describe("crop keyframe interpolation", () => {
  const frames = [{ at: 10, x: 20 }, { at: 20, x: 80 }];
  it("interpolates smoothly between keyframes", () => {
    expect(getCropXAtTime(frames, 10, 50, 0)).toBe(20);
    expect(getCropXAtTime(frames, 15, 50, 0)).toBe(50);
    expect(getCropXAtTime(frames, 20, 50, 0)).toBe(80);
  });
  it("interpolates from the base crop to the first keyframe and holds the last", () => {
    expect(getCropXAtTime(frames, 5, 50, 0)).toBe(35);
    expect(getCropXAtTime(frames, 30, 50, 0)).toBe(80);
  });
  it("validates frame bounds, unique timestamps and count", () => {
    expect(() => validateCropKeyframes(frames, 30)).not.toThrow();
    expect(() => validateCropKeyframes([{ at: -1, x: 50 }])).toThrow();
    expect(() => validateCropKeyframes([{ at: 1, x: 101 }])).toThrow();
    expect(() => validateCropKeyframes([{ at: 1, x: 50 }, { at: 1, x: 70 }])).toThrow();
  });
});
