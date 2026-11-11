import { describe, expect, it } from "vitest";
import { getActiveBrollOverlayId, validateBrollOverlays } from "./broll-edit";

describe("B-roll overlay selection", () => {
  const overlays = [
    { id: "broll-a", name: "A", file: new Blob(["a"], { type: "video/mp4" }), start: 10, end: 16, sourceOffset: 0, layout: "pip" as const, scale: 35 },
    { id: "broll-b", name: "B", file: new Blob(["b"], { type: "video/mp4" }), start: 20, end: 25, sourceOffset: 2, layout: "full" as const, scale: 40 },
  ];
  it("returns the overlay active at the source timestamp", () => {
    expect(getActiveBrollOverlayId(overlays, 9.9)).toBeNull();
    expect(getActiveBrollOverlayId(overlays, 10)).toBe("broll-a");
    expect(getActiveBrollOverlayId(overlays, 22)).toBe("broll-b");
    expect(getActiveBrollOverlayId(overlays, 25)).toBeNull();
  });
  it("validates video type, interval, layout and size constraints", () => {
    expect(() => validateBrollOverlays(overlays, 0, 30)).not.toThrow();
    expect(() => validateBrollOverlays([{ ...overlays[0]!, end: 31 }], 0, 30)).toThrow();
    expect(() => validateBrollOverlays([{ ...overlays[0]!, layout: "unknown" as never }], 0, 30)).toThrow();
    expect(() => validateBrollOverlays([{ ...overlays[0]!, file: new Blob(["x"], { type: "video/avi" }) }], 0, 30)).toThrow();
  });
});

describe("B-roll validation edge cases", () => {
  it("rejects duplicate ids, invalid offsets and invalid scale", () => {
    const base = { id: "b", name: "B-roll", file: new Blob(["b"], { type: "video/mp4" }), start: 1, end: 5, sourceOffset: 0, layout: "pip" as const, scale: 35 };
    expect(() => validateBrollOverlays([base, base], 0, 10)).toThrow();
    expect(() => validateBrollOverlays([{ ...base, sourceOffset: 61 }], 0, 10)).toThrow();
    expect(() => validateBrollOverlays([{ ...base, scale: 70 }], 0, 10)).toThrow();
  });
});
