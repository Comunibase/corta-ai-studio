import { describe, expect, it } from "vitest";

import { getAudioTrackGain, getAudioTrackPosition, getDuckedMusicVolume } from "./audio-preview";

describe("audio preview position", () => {
  it("waits until the configured narration offset", () => {
    expect(getAudioTrackPosition(14, 10, 5, 20, false)).toBeNull();
    expect(getAudioTrackPosition(15, 10, 5, 20, false)).toBe(0);
  });

  it("maps playback time into a looping music track", () => {
    expect(getAudioTrackPosition(26, 10, 0, 8, true)).toBe(0);
    expect(getAudioTrackPosition(29, 10, 0, 8, true)).toBe(3);
  });
  it("continues music from a persisted source offset after splitting a clip", () => {
    expect(getAudioTrackPosition(20, 20, 0, 8, true, 5)).toBe(5);
    expect(getAudioTrackPosition(23, 20, 0, 8, true, 5)).toBe(0);
  });
  it("continues narration from its source offset and stops at the true end", () => {
    expect(getAudioTrackPosition(20, 20, 0, 12, false, 7)).toBe(7);
    expect(getAudioTrackPosition(24, 20, 0, 12, false, 7)).toBe(11);
    expect(getAudioTrackPosition(25, 20, 0, 12, false, 7)).toBeNull();
  });

  it("stops a non-looping narration after its duration", () => {
    expect(getAudioTrackPosition(17.99, 10, 3, 5, false)).toBeCloseTo(4.99);
    expect(getAudioTrackPosition(18, 10, 3, 5, false)).toBeNull();
  });
});

describe("audio preview gain", () => {
  it("applies fade-in and fade-out envelopes", () => {
    expect(getAudioTrackGain(0, 10, 2, 2, 0.8)).toBe(0);
    expect(getAudioTrackGain(1, 10, 2, 2, 0.8)).toBeCloseTo(0.4);
    expect(getAudioTrackGain(5, 10, 2, 2, 0.8)).toBeCloseTo(0.8);
    expect(getAudioTrackGain(9, 10, 2, 2, 0.8)).toBeCloseTo(0.4);
    expect(getAudioTrackGain(10, 10, 2, 2, 0.8)).toBe(0);
  });

  it("clamps fades to half of a short narration so preview matches export", () => {
    expect(getAudioTrackGain(0, 3, 0, 5, 1)).toBe(1);
    expect(getAudioTrackGain(1.5, 3, 0, 5, 1)).toBe(1);
    expect(getAudioTrackGain(2.25, 3, 0, 5, 1)).toBeCloseTo(0.5);
    expect(getAudioTrackGain(3, 3, 0, 5, 1)).toBe(0);
  });

  it("returns silence for invalid gain parameters", () => {
    expect(getAudioTrackGain(1, 0, 0, 0, 0.5)).toBe(0);
    expect(getAudioTrackGain(1, 10, 0, 0, 2)).toBe(0);
  });
});

describe("original audio fade envelope", () => {
  it("fades the source audio in and out over the clip duration", () => {
    expect(getAudioTrackGain(0, 20, 2, 3, 1)).toBe(0);
    expect(getAudioTrackGain(1, 20, 2, 3, 1)).toBeCloseTo(0.5);
    expect(getAudioTrackGain(10, 20, 2, 3, 1)).toBe(1);
    expect(getAudioTrackGain(18.5, 20, 2, 3, 1)).toBeCloseTo(0.5);
    expect(getAudioTrackGain(20, 20, 2, 3, 1)).toBe(0);
  });
});

describe("music ducking", () => {
  it("reduces music to 35% only while narration is active", () => {
    expect(getDuckedMusicVolume(0.8, true, true)).toBeCloseTo(0.28);
    expect(getDuckedMusicVolume(0.8, true, false)).toBe(0.8);
    expect(getDuckedMusicVolume(0.8, false, true)).toBe(0.8);
  });
  it("returns silence for invalid music volume", () => {
    expect(getDuckedMusicVolume(1.1, true, true)).toBe(0);
  });
});


describe("audio source offsets", () => {
  it("wraps a long music source offset through the loop", () => {
    expect(getAudioTrackPosition(20, 20, 0, 8, true, 19)).toBe(3);
  });
  it("returns silence when a narration source offset has reached the end", () => {
    expect(getAudioTrackPosition(20, 20, 0, 8, false, 8)).toBeNull();
  });
});
