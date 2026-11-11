import { describe, expect, it } from "vitest";
import { calculateFrameDifference, selectSceneChanges } from "./scene-detection";

describe("calculateFrameDifference", () => {
  it("returns zero for identical frames", () => {
    const frame = new Uint8ClampedArray([10, 20, 30, 255, 40, 50, 60, 255]);
    expect(calculateFrameDifference(frame, new Uint8ClampedArray(frame))).toBe(0);
  });
  it("normalizes maximum RGB difference to one", () => {
    expect(calculateFrameDifference(new Uint8ClampedArray([0, 0, 0, 255]), new Uint8ClampedArray([255, 255, 255, 255]))).toBe(1);
  });
  it("rejects mismatched or invalid pixel buffers", () => {
    expect(() => calculateFrameDifference(new Uint8ClampedArray(), new Uint8ClampedArray())).toThrow(TypeError);
    expect(() => calculateFrameDifference(new Uint8ClampedArray([0, 0, 0, 255]), new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]))).toThrow(TypeError);
  });
});

describe("selectSceneChanges", () => {
  it("filters weak changes and keeps the strongest candidate within the gap", () => {
    expect(selectSceneChanges([
      { index: 1, time: 1, score: 0.1 },
      { index: 2, time: 2, score: 0.31 },
      { index: 3, time: 2.5, score: 0.48 },
      { index: 4, time: 4, score: 0.35 },
    ])).toEqual([
      { index: 3, time: 2.5, score: 0.48 },
      { index: 4, time: 4, score: 0.35 },
    ]);
  });
  it("sorts candidates by time and rejects invalid parameters", () => {
    expect(selectSceneChanges([
      { index: 2, time: 3, score: 0.4 },
      { index: 1, time: 1, score: 0.3 },
    ], 0.2, 1)).toHaveLength(2);
    expect(() => selectSceneChanges([], 1.2)).toThrow(RangeError);
    expect(() => selectSceneChanges([], 0.2, -1)).toThrow(RangeError);
  });
});
