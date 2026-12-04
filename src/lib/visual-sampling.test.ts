import { describe, expect, it } from "vitest";

import { getVisualSamplingInterval, MAX_VISUAL_SAMPLES, planVisualSamples } from "./visual-sampling";

describe("planVisualSamples", () => {
  it("samples short videos at no more than one frame per second", () => {
    expect(planVisualSamples(5).map((point) => point.time)).toEqual([0, 1, 2, 3, 4]);
  });

  it("keeps long videos within the fixed sample budget", () => {
    const points = planVisualSamples(30 * 60);
    expect(points).toHaveLength(MAX_VISUAL_SAMPLES);
    expect(points[0]?.time).toBe(0);
    expect(points.at(-1)?.time).toBeLessThan(30 * 60);
    expect(getVisualSamplingInterval(30 * 60)).toBeGreaterThan(1);
  });

  it("supports a smaller caller-defined budget", () => {
    expect(planVisualSamples(60, 6).map((point) => point.time)).toEqual([0, 10, 20, 30, 40, 50]);
  });

  it("handles a video shorter than one second", () => {
    expect(planVisualSamples(0.4)).toEqual([{ index: 0, time: 0 }]);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, 1801])(
    "rejects invalid or overlong duration: %s",
    (duration) => {
      expect(() => planVisualSamples(duration)).toThrow(RangeError);
    },
  );

  it.each([0, -1, 1.5, MAX_VISUAL_SAMPLES + 1])("rejects invalid sample budget: %s", (budget) => {
    expect(() => planVisualSamples(20, budget)).toThrow(RangeError);
  });
});
