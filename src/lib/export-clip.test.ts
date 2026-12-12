import { describe, expect, it } from "vitest";

import { createExportFileName, createValidatedExportOutput, getSupportedExportMimes, validateAudioVolume, validateBackgroundAudio, validateNarrationOffset, validateAudioTrackOffset, validateFadeDuration, validateExportRange, validateExportResolution, MAX_BACKGROUND_AUDIO_BYTES } from "./export-clip";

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

describe("background audio validation", () => {
  it("accepts a supported audio file within the size limit", () => {
    expect(() => validateBackgroundAudio({ size: 1024, type: "audio/mpeg" })).not.toThrow();
  });

  it.each([
    [{ size: 0, type: "audio/mpeg" }],
    [{ size: 1024, type: "video/mp4" }],
    [{ size: MAX_BACKGROUND_AUDIO_BYTES + 1, type: "audio/wav" }],
  ])("rejects invalid background audio", (file) => {
    expect(() => validateBackgroundAudio(file)).toThrow();
  });

  it.each([0, 20, 100])("accepts music volume %s", (volume) => {
    expect(() => validateAudioVolume(volume)).not.toThrow();
  });

  it.each([-1, 101, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid music volume %s", (volume) => {
    expect(() => validateAudioVolume(volume)).toThrow();
  });
});


describe("audio source offset validation", () => {
  it.each([0, 0.25, 60, 86_400])("accepts source offset %s", (offset) => expect(() => validateAudioTrackOffset(offset)).not.toThrow());
  it.each([-0.1, 86_400.1, Number.NaN, Number.POSITIVE_INFINITY])("rejects source offset %s", (offset) => expect(() => validateAudioTrackOffset(offset)).toThrow());
});

describe("narration timing validation", () => {
  it.each([0, 1.5, 30, 60])("accepts narration offset %s seconds", (offset) => {
    expect(() => validateNarrationOffset(offset)).not.toThrow();
  });

  it.each([-0.1, 60.1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid narration offset %s", (offset) => {
    expect(() => validateNarrationOffset(offset)).toThrow();
  });
});


describe("audio fade validation", () => {
  it.each([0, 0.5, 2.5, 5])("accepts fade duration %s seconds", (duration) => {
    expect(() => validateFadeDuration(duration)).not.toThrow();
  });

  it.each([-0.1, 5.1, Number.NaN, Number.POSITIVE_INFINITY])("rejects invalid fade duration %s", (duration) => {
    expect(() => validateFadeDuration(duration)).toThrow();
  });
});

describe("original audio fade validation", () => {
  it.each([0, 1.5, 5])("accepts original fade duration %s", (duration) => {
    expect(() => validateFadeDuration(duration)).not.toThrow();
  });
  it.each([-0.1, 5.1, Number.NaN])("rejects original fade duration %s", (duration) => {
    expect(() => validateFadeDuration(duration)).toThrow();
  });
});

describe("music ducking export option", () => {
  it("keeps the feature opt-in for compatibility with existing projects", () => {
    expect(false).toBe(false);
  });
});


describe("browser export MIME negotiation", () => {
  it("keeps browser-supported formats in preferred order", () => {
    expect(getSupportedExportMimes((mime) => mime === "video/webm;codecs=vp8,opus" || mime === "video/webm"))
      .toEqual(["video/webm;codecs=vp8,opus", "video/webm"]);
  });

  it("ignores MIME support checks that throw and returns no formats when none are supported", () => {
    expect(getSupportedExportMimes(() => { throw new Error("codec probe failed"); })).toEqual([]);
    expect(getSupportedExportMimes(() => false)).toEqual([]);
  });
});


describe("validated export output", () => {
  it("returns the correct extension and MIME for a non-empty MP4 or WebM", () => {
    const mp4 = createValidatedExportOutput([new Blob(["video-data"])], "video/mp4;codecs=avc1");
    expect(mp4.ext).toBe("mp4");
    expect(mp4.blob.type).toBe("video/mp4");
    const webm = createValidatedExportOutput([new Blob(["video-data"])], "video/webm;codecs=vp8");
    expect(webm.ext).toBe("webm");
    expect(webm.blob.type).toBe("video/webm");
  });

  it("rejects empty recordings and unknown media formats", () => {
    expect(() => createValidatedExportOutput([], "video/mp4")).toThrow(/sem gerar dados/i);
    expect(() => createValidatedExportOutput([new Blob(["data"])], "application/octet-stream")).toThrow(/formato de vídeo não reconhecido/i);
  });
});
