import { describe, expect, it } from "vitest";
import { getActiveBrollOverlayId, getActiveBrollOverlayIds, getBrollOpacity, validateBrollOverlays, validateBrollSourceDuration } from "./broll-edit";

describe("B-roll overlay selection", () => {
  const overlays = [
    { id: "broll-a", name: "A", file: new Blob(["a"], { type: "video/mp4" }), start: 10, end: 16, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 0.5, transitionOut: 0.5 },
    { id: "broll-b", name: "B", file: new Blob(["b"], { type: "video/mp4" }), start: 20, end: 25, sourceOffset: 2, layout: "full" as const, scale: 40, transitionIn: 0, transitionOut: 0 },
  ];
  it("returns every active overlay in timeline order", () => {
    expect(getActiveBrollOverlayIds(overlays, 9.9)).toEqual([]);
    expect(getActiveBrollOverlayIds(overlays, 10)).toEqual(["broll-a"]);
    expect(getActiveBrollOverlayIds(overlays, 22)).toEqual(["broll-b"]);
    expect(getActiveBrollOverlayIds(overlays, 25)).toEqual([]);
    const concurrent = [{ ...overlays[1]!, start: 12, end: 18 }, overlays[0]!];
    expect(getActiveBrollOverlayIds(concurrent, 13)).toEqual(["broll-a", "broll-b"]);
    expect(getActiveBrollOverlayId(concurrent, 13)).toBe("broll-b");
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
    const base = { id: "b", name: "B-roll", file: new Blob(["b"], { type: "video/mp4" }), start: 1, end: 5, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 0, transitionOut: 0 };
    expect(() => validateBrollOverlays([base, base], 0, 10)).toThrow();
    expect(() => validateBrollOverlays([{ ...base, sourceOffset: 61 }], 0, 10)).toThrow();
    expect(() => validateBrollOverlays([{ ...base, scale: 70 }], 0, 10)).toThrow();
  });
});

describe("B-roll transitions", () => {
  const overlay = { id: "fade", name: "Fade", file: new Blob(["x"], { type: "video/mp4" }), start: 10, end: 20, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 2, transitionOut: 2 };
  it("ramps opacity at the start and end of an overlay", () => {
    expect(getBrollOpacity(overlay, 10)).toBe(0);
    expect(getBrollOpacity(overlay, 11)).toBeCloseTo(0.5);
    expect(getBrollOpacity(overlay, 15)).toBe(1);
    expect(getBrollOpacity(overlay, 19)).toBeCloseTo(0.5);
    expect(getBrollOpacity(overlay, 20)).toBe(0);
  });
});


describe("B-roll source duration", () => {
  const overlay = { id: "short", name: "Apoio curto", file: new Blob(["x"], { type: "video/mp4" }), start: 10, end: 15, sourceOffset: 2, layout: "pip" as const, scale: 35, transitionIn: 0, transitionOut: 0 };

  it("accepts a source that covers the complete overlay interval", () => {
    expect(() => validateBrollSourceDuration(overlay, 7)).not.toThrow();
  });

  it("rejects a source that ends before the overlay interval", () => {
    expect(() => validateBrollSourceDuration(overlay, 6.9)).toThrow("curto demais");
    expect(() => validateBrollSourceDuration(overlay, Number.NaN)).toThrow();
  });
});

describe("B-roll de foto (banco de imagem)", () => {
  const photo = { id: "photo", name: "pixabay-photo-101.jpg", file: new Blob(["jpg"], { type: "image/jpeg" }), start: 10, end: 15, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 0, transitionOut: 0 };

  it("accepts image types in the same overlay model", () => {
    expect(() => validateBrollOverlays([photo], 0, 30)).not.toThrow();
    expect(() => validateBrollOverlays([{ ...photo, file: new Blob(["x"], { type: "image/png" }) }], 0, 30)).not.toThrow();
    expect(() => validateBrollOverlays([{ ...photo, file: new Blob(["x"], { type: "image/gif" }) }], 0, 30)).toThrow();
  });

  it("photo has no source duration to validate", () => {
    expect(() => validateBrollSourceDuration(photo, 0)).not.toThrow();
    expect(() => validateBrollSourceDuration(photo, Number.NaN)).not.toThrow();
  });
});
