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


describe("multicamera transition sequence validation", () => {
  const angles = [{ id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 },
    { id: "camera-c", name: "Câmera C", file: new Blob(["c"], { type: "video/mp4" }), syncOffset: 0 }];

  it("accepts sequential dissolves that meet exactly without overlapping", () => {
    expect(() => validateCameraSwitches([
      { at: 10, angleId: "camera-b", transitionDuration: 1 },
      { at: 11, angleId: "camera-c", transitionDuration: 2 },
    ], angles)).not.toThrow();
  });

  it("rejects overlapping dissolves and duplicate switch timestamps", () => {
    expect(() => validateCameraSwitches([
      { at: 10, angleId: "camera-b", transitionDuration: 1.1 },
      { at: 11, angleId: "camera-c", transitionDuration: 0.5 },
    ], angles)).toThrow("As dissoluções de câmera não podem se sobrepor.");
    expect(() => validateCameraSwitches([
      { at: 10, angleId: "camera-b" }, { at: 10, angleId: "camera-c" },
    ], angles)).toThrow("Troca de câmera inválida.");
  });

  it("rejects non-finite transition durations", () => {
    expect(() => validateCameraSwitches([{ at: 10, angleId: "camera-b", transitionDuration: Number.NaN }], angles)).toThrow();
  });
});


describe("multicamera clip-bound validation", () => {
  const angles = [{ id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 }];

  it("accepts a dissolve ending exactly at the clip boundary", () => {
    expect(() => validateCameraSwitches([{ at: 20, angleId: "camera-b", transitionDuration: 2 }], angles, 10, 22)).not.toThrow();
  });

  it("rejects switches outside the export range and dissolves ending after it", () => {
    expect(() => validateCameraSwitches([{ at: 9, angleId: "camera-b" }], angles, 10, 22)).toThrow();
    expect(() => validateCameraSwitches([{ at: 20, angleId: "camera-b", transitionDuration: 2.1 }], angles, 10, 22)).toThrow();
    expect(() => validateCameraSwitches([{ at: 21, angleId: "camera-b", transitionDuration: 2 }], angles, 10, 22)).toThrow();
  });
});
