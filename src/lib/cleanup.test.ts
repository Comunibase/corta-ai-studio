import { describe, expect, it } from "vitest";
import {
  absoluteToCleanTime,
  activeCleanupRanges,
  buildPlaybackSegments,
  cleanToAbsoluteTime,
  cleanupRemovedSeconds,
  detectKeepRanges,
  isFillerWord,
  keepRangesDuration,
  playbackDuration,
  playbackElapsed, remapCaptionCues,
  snapToKeepRanges,
  validateClipCleanup,
  validateKeepRanges,
} from "./cleanup";

const w = (word: string, start: number, end: number) => ({ word, start, end });

describe("detectKeepRanges", () => {
  it("cuts a long pause down to a short breath", () => {
    const ranges = detectKeepRanges(
      [w("oi", 10.5, 11), w("tudo", 11.1, 11.6), w("bem", 14, 14.5)],
      10,
      20,
    );
    expect(ranges).toEqual([
      { start: 10.28, end: 11.71 },
      { start: 13.89, end: 14.72 },
    ]);
  });

  it("keeps short pauses inside a single range", () => {
    expect(detectKeepRanges([w("oi", 10.2, 10.6), w("bem", 11, 11.4)], 10, 12)).toEqual([
      { start: 10, end: 11.62 },
    ]);
  });

  it("trims clip edges leaving the breath", () => {
    expect(detectKeepRanges([w("oi", 12, 13)], 10, 15)).toEqual([{ start: 11.78, end: 13.22 }]);
  });

  it("removes an isolated filler between pauses", () => {
    const ranges = detectKeepRanges(
      [w("oi", 10, 10.4), w("tipo", 11, 11.3), w("bem", 12, 12.4)],
      9.5,
      13,
    );
    expect(ranges).toEqual([
      { start: 9.78, end: 10.51 },
      { start: 11.89, end: 12.62 },
    ]);
  });

  it("does not eat a filler-shaped real word without pauses around it", () => {
    const ranges = detectKeepRanges(
      [w("que", 10, 10.3), w("tipo", 10.35, 10.6), w("de", 10.65, 10.8)],
      9.8,
      11.2,
    );
    expect(ranges).toEqual([{ start: 9.8, end: 11.02 }]);
  });

  it("keeps fillers when removeFillers is off", () => {
    const ranges = detectKeepRanges(
      [w("oi", 10, 10.4), w("tipo", 11, 11.3), w("bem", 12, 12.4)],
      9.5,
      13,
      { removeFillers: false },
    );
    expect(ranges).toHaveLength(3);
    expect(ranges[1]).toEqual({ start: 10.89, end: 11.41 });
  });

  it("returns no ranges without words, with only fillers, or for an invalid clip", () => {
    expect(detectKeepRanges([], 10, 20)).toEqual([]);
    expect(detectKeepRanges([w("ééé", 11, 11.5)], 10, 20)).toEqual([]);
    expect(detectKeepRanges([w("oi", 11, 11.5)], 20, 10)).toEqual([]);
  });

  it("clamps words that cross the clip edges", () => {
    expect(detectKeepRanges([w("oi", 9, 10.5), w("bem", 11, 13)], 10, 12)).toEqual([
      { start: 10, end: 12 },
    ]);
  });
});

describe("isFillerWord", () => {
  it("is conservative with real words", () => {
    expect(isFillerWord("é", 1, 1)).toBe(false);
    expect(isFillerWord("casa", 1, 1)).toBe(false);
    expect(isFillerWord("hum", 0.1, 1)).toBe(false);
  });

  it("flags hesitations and isolated fillers", () => {
    expect(isFillerWord("ééé", 0, 0)).toBe(true);
    expect(isFillerWord("ããã", 0, 0)).toBe(true);
    expect(isFillerWord("hum", 0.5, 0.5)).toBe(true);
    expect(isFillerWord("tipo", 0.5, 0.5)).toBe(true);
  });
});

describe("clean time remapping", () => {
  const ranges = [
    { start: 10, end: 12 },
    { start: 15, end: 18 },
  ];

  it("measures kept and removed duration", () => {
    expect(keepRangesDuration(ranges)).toBe(5);
    expect(cleanupRemovedSeconds(10, 20, ranges)).toBe(5);
  });

  it("maps absolute time to clean time", () => {
    expect(absoluteToCleanTime(9, ranges)).toBe(0);
    expect(absoluteToCleanTime(11, ranges)).toBe(1);
    expect(absoluteToCleanTime(13, ranges)).toBe(2);
    expect(absoluteToCleanTime(16, ranges)).toBe(3);
    expect(absoluteToCleanTime(99, ranges)).toBe(5);
  });

  it("maps clean time back to absolute time", () => {
    expect(cleanToAbsoluteTime(0, ranges)).toBe(10);
    expect(cleanToAbsoluteTime(2, ranges)).toBe(12);
    expect(cleanToAbsoluteTime(3, ranges)).toBe(16);
    expect(cleanToAbsoluteTime(5, ranges)).toBe(18);
    expect(cleanToAbsoluteTime(99, ranges)).toBe(18);
  });

  it("snaps a manual seek to the next kept range", () => {
    expect(snapToKeepRanges(11, ranges)).toEqual({ time: 11, index: 0 });
    expect(snapToKeepRanges(13, ranges)).toEqual({ time: 15, index: 1 });
    expect(snapToKeepRanges(18, ranges)).toBeNull(); }); it("remaps caption cues to clean time and drops removed ones", () => { expect(remapCaptionCues([{ start: 10.5, end: 11.5, text: "oi" }, { start: 12.5, end: 14, text: "pausa" }, { start: 15.5, end: 17, text: "bem" }], ranges)).toEqual([{ start: 0.5, end: 1.5, text: "oi" }, { start: 2.5, end: 4, text: "bem" }]);
  });
});

describe("cleanup validation", () => {
  it("accepts ordered ranges inside the clip and clamps tiny overshoot", () => {
    expect(validateKeepRanges([{ start: 9.999, end: 12 }], 10, 20)).toEqual([
      { start: 10, end: 12 },
    ]);
  });

  it("rejects overlapping, unsorted, or out-of-clip ranges", () => {
    expect(validateKeepRanges([{ start: 10, end: 13 }, { start: 12, end: 14 }], 10, 20)).toBeUndefined();
    expect(validateKeepRanges([{ start: 15, end: 16 }, { start: 11, end: 12 }], 10, 20)).toBeUndefined();
    expect(validateKeepRanges([{ start: 9, end: 12 }], 10, 20)).toBeUndefined();
    expect(validateKeepRanges([{ start: 18, end: 21 }], 10, 20)).toBeUndefined();
    expect(validateKeepRanges("nope", 10, 20)).toBeUndefined();
  });

  it("rejects an enabled cleanup without ranges but keeps a disabled one", () => {
    expect(validateClipCleanup({ enabled: true, keepRanges: [] }, 10, 20)).toBeUndefined();
    expect(validateClipCleanup({ enabled: false, keepRanges: [] }, 10, 20)).toEqual({
      enabled: false,
      removeFillers: true,
      keepRanges: [],
    });
    expect(validateClipCleanup({ enabled: "yes", keepRanges: [] }, 10, 20)).toBeUndefined();
    expect(validateClipCleanup(undefined, 10, 20)).toBeUndefined();
  });

  it("only exposes ranges for an enabled, valid cleanup", () => {
    const ranges = [{ start: 11, end: 12 }];
    expect(activeCleanupRanges({ enabled: true, removeFillers: true, keepRanges: ranges }, 10, 20)).toEqual(ranges);
    expect(activeCleanupRanges({ enabled: false, removeFillers: true, keepRanges: ranges }, 10, 20)).toBeUndefined();
    expect(activeCleanupRanges({ enabled: true, removeFillers: true, keepRanges: [{ start: 1, end: 2 }] }, 10, 20)).toBeUndefined();
    expect(activeCleanupRanges(undefined, 10, 20)).toBeUndefined();
  });
});

describe("buildPlaybackSegments", () => {
  it("puts the hook segment first, then the kept ranges", () => {
    const segments = buildPlaybackSegments({
      start: 10,
      end: 20,
      hookSegment: { start: 15, end: 18 },
      cleanup: {
        enabled: true,
        removeFillers: true,
        keepRanges: [
          { start: 10, end: 12 },
          { start: 15, end: 18 },
        ],
      },
    });
    expect(segments).toEqual([
      { start: 15, end: 18, kind: "hook" },
      { start: 10, end: 12, kind: "main" },
      { start: 15, end: 18, kind: "main" },
    ]);
    expect(playbackDuration(segments)).toBe(8);
    expect(playbackElapsed(segments, 2, 16)).toBe(6);
  });

  it("falls back to the whole clip when cleanup is off or absent", () => {
    expect(buildPlaybackSegments({ start: 10, end: 20 })).toEqual([
      { start: 10, end: 20, kind: "main" },
    ]);
    expect(
      buildPlaybackSegments({
        start: 10,
        end: 20,
        cleanup: { enabled: false, removeFillers: true, keepRanges: [{ start: 11, end: 12 }] },
      }),
    ).toEqual([{ start: 10, end: 20, kind: "main" }]);
  });

  it("throws instead of exporting a partial clip for an invalid enabled cleanup", () => {
    expect(() =>
      buildPlaybackSegments({
        start: 10,
        end: 20,
        cleanup: { enabled: true, removeFillers: true, keepRanges: [] },
      }),
    ).toThrow();
  });
});
