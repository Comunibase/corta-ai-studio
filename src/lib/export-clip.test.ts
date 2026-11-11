import { describe, expect, it } from "vitest";

import { createExportFileName, validateExportRange, validateExportResolution } from "./export-clip";

describe("export range validation", () => {
  it("accepts a valid time range and horizontal crop", () => {
    expect(() => validateExportRange(12, 42, 50)).not.toThrow();
  });

  it.each([
    [Number.NaN, 10, 50],
    [0, Number.POSITIVE_INFINITY, 50],
    [-1, 10, 50],
    [10, 10, 50],
    [12, 8, 50],
    [12, 42, Number.NaN],
    [12, 42, -1],
    [12, 42, 101],
    [0, 91, 50],
    [0, 5, 50],
  ])("rejects invalid export values (%s, %s, %s)", (start, end, cropX) => {
    expect(() => validateExportRange(start, end, cropX)).toThrow();
  });
});


describe("export file names", () => {
  it("creates a safe readable file name from an accented title", () => {
    expect(createExportFileName("Meu Corte Incrível!", "mp4")).toBe("corta-meu-corte-incrivel.mp4");
  });

  it("uses a fallback for empty titles and only allows supported extensions", () => {
    expect(createExportFileName("!!!", "exe")).toBe("corta-video.webm");
  });
});


describe("export resolution", () => {
  it.each([720, 1080])("accepts %sp output", (resolution) => {
    expect(() => validateExportResolution(resolution)).not.toThrow();
  });

  it.each([360, 1440, 0, Number.NaN])("rejects unsupported resolution %s", (resolution) => {
    expect(() => validateExportResolution(resolution)).toThrow();
  });
});
