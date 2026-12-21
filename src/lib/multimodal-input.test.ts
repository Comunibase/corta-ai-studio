import { describe, expect, it } from "vitest";

import { buildMultimodalAnalysisInput } from "./multimodal-input";
import type { CapturedVideoFrame } from "./video-frames";

const frame = (index: number, time: number): CapturedVideoFrame => ({
  index,
  time,
  blob: new Blob(["jpeg-data"], { type: "image/jpeg" }),
  mimeType: "image/jpeg",
  width: 640,
  height: 360,
});

describe("buildMultimodalAnalysisInput", () => {
  it("aligns each frame with nearby transcript passages", () => {
    const input = buildMultimodalAnalysisInput(
      30,
      [
        { start: 2, end: 4, text: "Abertura do vídeo" },
        { start: 10, end: 12, text: "Uma frase importante" },
        { start: 20, end: 22, text: "Encerramento" },
      ],
      [frame(2, 10.5), frame(1, 2.5)],
    );

    expect(input.frames.map((item) => item.time)).toEqual([2.5, 10.5]);
    expect(input.frames[0]!.nearbySpeech.map((item) => item.text)).toEqual(["Abertura do vídeo"]);
    expect(input.frames[1]!.nearbySpeech.map((item) => item.text)).toEqual(["Uma frase importante"]);
  });

  it("rejects transcript segments outside the source duration", () => {
    expect(() => buildMultimodalAnalysisInput(
      10,
      [{ start: 9, end: 11, text: "Fora da duração" }],
      [frame(0, 2)],
    )).toThrow(RangeError);
  });

  it("rejects frames outside the source duration", () => {
    expect(() => buildMultimodalAnalysisInput(
      10,
      [],
      [frame(0, 11)],
    )).toThrow(RangeError);
  });

  it("rejects a JPEG label when the underlying Blob MIME type differs", () => {
    const invalidFrame = { ...frame(0, 2), blob: new Blob(["not jpeg"], { type: "image/png" }) };
    expect(() => buildMultimodalAnalysisInput(10, [], [invalidFrame])).toThrow(RangeError);
  });

  it("rejects duplicated frame indexes", () => {
    expect(() => buildMultimodalAnalysisInput(
      10,
      [],
      [frame(0, 2), frame(0, 4)],
    )).toThrow(RangeError);
  });

  it("rejects empty frame sets and invalid source duration", () => {
    expect(() => buildMultimodalAnalysisInput(10, [], [])).toThrow(RangeError);
    expect(() => buildMultimodalAnalysisInput(0, [], [frame(0, 0)])).toThrow(RangeError);
  });

  it("validates and orders timestamped WAV evidence", () => {
    const audio = [
      { index: 1, start: 8, end: 10, mimeType: "audio/wav" as const, blob: new Blob([new Uint8Array(44)], { type: "audio/wav" }) },
      { index: 0, start: 2, end: 4, mimeType: "audio/wav" as const, blob: new Blob([new Uint8Array(44)], { type: "audio/wav" }) },
    ];
    const input = buildMultimodalAnalysisInput(20, [], [frame(0, 2)], 2, audio);
    expect(input.audio?.map((item) => item.index)).toEqual([0, 1]);

    expect(() => buildMultimodalAnalysisInput(20, [], [frame(0, 2)], 2, [
      { ...audio[0]!, end: 21 },
    ])).toThrow(RangeError);
  });

  it("supports a caller-defined transcript context window", () => {
    const input = buildMultimodalAnalysisInput(
      10,
      [{ start: 4, end: 5, text: "Trecho próximo" }],
      [frame(0, 7)],
      1,
    );
    expect(input.frames[0]!.nearbySpeech).toHaveLength(0);
  });
});
