import { describe, expect, it } from "vitest";

import { SAMPLE_RATE, audioBufferToMono16k, chunkPcm, encodeWav } from "./audio";


describe("audioBufferToMono16k", () => {
  function fakeAudio(channels: Float32Array<ArrayBuffer>[], sampleRate: number) {
    return {
      length: channels[0]?.length ?? 0,
      numberOfChannels: channels.length,
      sampleRate,
      getChannelData: (channel: number) => {
        const data = channels[channel];
        if (!data) throw new RangeError("Missing audio channel");
        return data;
      },
    };
  }

  it("mixes stereo channels to mono at the existing 16 kHz rate", () => {
    const audio = fakeAudio([new Float32Array([1, 0]), new Float32Array([0, 1])], SAMPLE_RATE);
    expect(Array.from(audioBufferToMono16k(audio))).toEqual([0.5, 0.5]);
  });

  it("resamples while mixing without requiring an intermediate mono array", () => {
    const audio = fakeAudio([new Float32Array([0, 1, 0, -1])], 32000);
    expect(Array.from(audioBufferToMono16k(audio))).toEqual([0, 0]);
  });

  it("rejects invalid decoded audio metadata", () => {
    const audio = fakeAudio([new Float32Array([1])], 0);
    expect(() => audioBufferToMono16k(audio)).toThrow(RangeError);
  });
});

describe("chunkPcm", () => {
  it("splits PCM into windows with stable indexes and timestamps", () => {
    const pcm = new Float32Array(SAMPLE_RATE * 2).fill(0.1);
    const chunks = chunkPcm(pcm, 1);

    expect(chunks).toHaveLength(2);
    expect(chunks.map(({ index, start, end }) => ({ index, start, end }))).toEqual([
      { index: 0, start: 0, end: 1 },
      { index: 1, start: 1, end: 2 },
    ]);
    expect(chunks.every((chunk) => !chunk.silent)).toBe(true);
  });

  it("marks quiet windows as silent and skips tails shorter than half a second", () => {
    const pcm = new Float32Array(SAMPLE_RATE + SAMPLE_RATE * 0.25).fill(0.001);
    const chunks = chunkPcm(pcm, 1);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.silent).toBe(true);
  });

  it("rejects invalid window durations", () => {
    const pcm = new Float32Array(SAMPLE_RATE);
    expect(() => chunkPcm(pcm, 0)).toThrow(RangeError);
    expect(() => chunkPcm(pcm, Number.NaN)).toThrow(RangeError);
  });
});

describe("encodeWav", () => {
  it("writes a mono PCM WAV header and clamps sample values", async () => {
    const blob = encodeWav(new Float32Array([-2, 0, 2]));
    const bytes = new DataView(await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    }));

    expect(blob.type).toBe("audio/wav");
    expect(bytes.getUint32(4, true)).toBe(42);
    expect(bytes.getUint16(22, true)).toBe(1);
    expect(bytes.getUint32(24, true)).toBe(SAMPLE_RATE);
    expect(bytes.getUint32(40, true)).toBe(6);
    expect(bytes.getInt16(44, true)).toBe(-32768);
    expect(bytes.getInt16(48, true)).toBe(32767);
  });

  it("rejects invalid sample rates", () => {
    expect(() => encodeWav(new Float32Array(1), 0)).toThrow(RangeError);
  });
});
