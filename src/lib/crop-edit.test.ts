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
  it("supports smooth ease-in-out and hold-until-next-keyframe motion", () => {
    const smooth = [{ at: 10, x: 20 }, { at: 20, x: 80, easing: "ease-in-out" as const }];
    expect(getCropXAtTime(smooth, 12.5, 50, 0)).toBeCloseTo(29.375);
    const hold = [{ at: 10, x: 20 }, { at: 20, x: 80, easing: "hold" as const }];
    expect(getCropXAtTime(hold, 15, 50, 0)).toBe(20);
    expect(getCropXAtTime(hold, 20, 50, 0)).toBe(80);
  });
  it("keeps legacy keyframes linear and validates easing values", () => {
    expect(getCropXAtTime(frames, 15, 50, 0)).toBe(50);
    expect(() => validateCropKeyframes([{ at: 1, x: 50, easing: "bounce" as never }])).toThrow();
  });
  it("validates frame bounds, unique timestamps and count", () => {
    expect(() => validateCropKeyframes(frames, 30)).not.toThrow();
    expect(() => validateCropKeyframes([{ at: -1, x: 50 }])).toThrow();
    expect(() => validateCropKeyframes([{ at: 1, x: 101 }])).toThrow();
    expect(() => validateCropKeyframes([{ at: 1, x: 50 }, { at: 1, x: 70 }])).toThrow();
  });
});


describe("crop keyframes stay within the export interval", () => {
  it("accepts keyframes on the interval edges", () => {
    expect(() => validateCropKeyframes([{ at: 10, x: 30 }, { at: 20, x: 70 }], 20, 10)).not.toThrow();
  });

  it("rejects keyframes before or after the export interval", () => {
    expect(() => validateCropKeyframes([{ at: 9.9, x: 30 }], 20, 10)).toThrow();
    expect(() => validateCropKeyframes([{ at: 20.1, x: 70 }], 20, 10)).toThrow();
    expect(() => validateCropKeyframes([], 9, 10)).toThrow();
  });
});
