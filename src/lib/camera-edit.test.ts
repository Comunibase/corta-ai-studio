import { describe, expect, it } from "vitest";
import { getActiveCameraAngleId } from "./camera-edit";

describe("multicamera switch selection", () => {
  const switches = [{ at: 12, angleId: "camera-b" }, { at: 25, angleId: "camera-c" }, { at: 40, angleId: "camera-b" }];
  it("uses the most recent switch at or before the playhead", () => {
    expect(getActiveCameraAngleId(switches, 11.9)).toBeNull();
    expect(getActiveCameraAngleId(switches, 12)).toBe("camera-b");
    expect(getActiveCameraAngleId(switches, 30)).toBe("camera-c");
    expect(getActiveCameraAngleId(switches, 45)).toBe("camera-b");
  });
  it("returns null for a non-finite playhead", () => {
    expect(getActiveCameraAngleId(switches, Number.NaN)).toBeNull();
  });
});
