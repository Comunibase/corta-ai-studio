import { describe, expect, it } from "vitest";
import { getActiveCameraAngleId, getCameraTransitionState, validateCameraAngleSources, validateCameraSwitches } from "./camera-edit";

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
  it("calculates a dissolve from the previous angle into the new angle", () => {
    const sequence = [{ at: 10, angleId: "camera-b", transitionDuration: 1 }, { at: 20, angleId: "camera-c", transitionDuration: 2 }];
    expect(getCameraTransitionState(sequence, 10.5)).toEqual({ fromId: null, toId: "camera-b", progress: 0.5 });
    expect(getCameraTransitionState(sequence, 21)).toEqual({ fromId: "camera-b", toId: "camera-c", progress: 0.5 });
  });
  it("ends the dissolve at its exact duration and keeps legacy cuts hard", () => {
    expect(getCameraTransitionState([{ at: 10, angleId: "camera-b", transitionDuration: 1 }], 11)).toBeNull();
    expect(getCameraTransitionState([{ at: 10, angleId: "camera-b" }], 10.2)).toBeNull();
  });
});


describe("multicamera export validation", () => {
  const angle = { id: "angle-b", name: "Câmera B", file: new Blob(["camera"], { type: "video/mp4" }), syncOffset: 0 };

  it("accepts supported additional camera files and valid switches", () => {
    expect(() => validateCameraAngleSources([angle])).not.toThrow();
    expect(() => validateCameraSwitches([{ at: 12, angleId: "angle-b" }], [angle])).not.toThrow();
    expect(() => validateCameraSwitches([{ at: 12, angleId: "angle-b", transitionDuration: 2 }], [angle])).not.toThrow();
  });
  it("rejects transition durations outside zero to two seconds", () => {
    expect(() => validateCameraSwitches([{ at: 12, angleId: "angle-b", transitionDuration: 2.1 }], [angle])).toThrow();
  });

  it("rejects unsupported formats and invalid synchronization offsets", () => {
    expect(() => validateCameraAngleSources([{ ...angle, file: new Blob(["x"], { type: "video/avi" }) }])).toThrow();
    expect(() => validateCameraAngleSources([{ ...angle, syncOffset: 61 }])).toThrow();
    expect(() => validateCameraSwitches([{ at: -1, angleId: "angle-b" }], [angle])).toThrow();
    expect(() => validateCameraSwitches([{ at: 12, angleId: "missing" }], [angle])).toThrow();
  });
});
