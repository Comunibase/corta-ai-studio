import { describe, expect, it } from "vitest";

import { AudioChunkAssembler } from "./audio-stream";
import { SAMPLE_RATE } from "./audio";

describe("AudioChunkAssembler", () => {
  it("keeps 15-second windows contiguous when one decoded sample crosses a boundary", () => {
    const assembler = new AudioChunkAssembler(1);
    const chunks = assembler.push(new Float32Array(SAMPLE_RATE * 2).fill(0.1), 4.25);

    expect(chunks).toHaveLength(2);
    expect(chunks.map(({ index, start, end }) => ({ index, start, end }))).toEqual([
      { index: 0, start: 4.25, end: 5.25 },
      { index: 1, start: 5.25, end: 6.25 },
    ]);
  });

  it("trims audio before time zero while preserving the resulting timestamp", () => {
    const assembler = new AudioChunkAssembler(2);
    assembler.push(new Float32Array(SAMPLE_RATE).fill(0.1), -0.25);
    const [chunk] = assembler.flush();

    expect(chunk?.start).toBe(0);
    expect(chunk?.end).toBeCloseTo(0.75);
    expect(chunk?.samples).toHaveLength(SAMPLE_RATE * 0.75);
  });

  it("starts a new window after a real timestamp discontinuity", () => {
    const assembler = new AudioChunkAssembler(2);
    const first = new Float32Array(SAMPLE_RATE).fill(0.1);
    const second = new Float32Array(SAMPLE_RATE).fill(0.2);

    expect(assembler.push(first, 0)).toHaveLength(0);
    const afterGap = assembler.push(second, 1.2);
    const tail = assembler.flush();

    expect(afterGap).toHaveLength(1);
    expect(afterGap[0]?.start).toBe(0);
    expect(afterGap[0]?.end).toBe(1);
    expect(tail[0]?.start).toBeCloseTo(1.2);
    expect(tail[0]?.end).toBeCloseTo(2.2);
  });

  it("drops overlapping decoded frames instead of duplicating transcript time", () => {
    const assembler = new AudioChunkAssembler(2);
    assembler.push(new Float32Array(SAMPLE_RATE).fill(0.1), 0);
    assembler.push(new Float32Array(SAMPLE_RATE).fill(0.2), 0.5);
    const [chunk] = assembler.flush();

    expect(chunk?.start).toBe(0);
    expect(chunk?.end).toBeCloseTo(1.5);
    expect(chunk?.samples).toHaveLength(SAMPLE_RATE * 1.5);
  });

  it("continues chunk indexes and fills a small seek gap from the saved timestamp", () => {
    const assembler = new AudioChunkAssembler(2, { startIndex: 4, startTimestamp: 30 });
    assembler.push(new Float32Array(SAMPLE_RATE).fill(0.1), 30.02);
    const [chunk] = assembler.flush();

    expect(chunk?.index).toBe(4);
    expect(chunk?.start).toBe(30);
    expect(chunk?.end).toBeCloseTo(31.02);
    expect(chunk?.samples).toHaveLength(Math.round(SAMPLE_RATE * 1.02));
  });

  it("discards tails shorter than half a second", () => {
    const assembler = new AudioChunkAssembler(2);
    assembler.push(new Float32Array(SAMPLE_RATE * 0.25).fill(0.1), 0);
    expect(assembler.flush()).toHaveLength(0);
  });
});
