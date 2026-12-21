import { beforeEach, describe, expect, it, vi } from "vitest";

const media = vi.hoisted(() => ({
  getPrimaryAudioTrack: vi.fn(),
  samples: vi.fn(),
  dispose: vi.fn(),
  onInputConstruct: vi.fn(),
}));

vi.mock("mediabunny", () => ({
  MP4: {},
  QTFF: {},
  WEBM: {},
  BlobSource: class {
    constructor(_file: File) {}
  },
  Input: class {
    constructor(_options: unknown) { media.onInputConstruct(); }
    getPrimaryAudioTrack() {
      return media.getPrimaryAudioTrack();
    }
    dispose() {
      media.dispose();
    }
  },
  AudioSampleSink: class {
    constructor(_track: unknown) {}
    samples(startTimestamp?: number) {
      return media.samples(startTimestamp);
    }
  },
}));

import { decodeToMonoChunks } from "./audio-stream";

function makeSample(timestamp: number, value = 0.1) {
  const channel = new Float32Array(16_000).fill(value);
  const close = vi.fn();
  return {
    timestamp,
    toAudioBuffer: () => ({
      length: channel.length,
      numberOfChannels: 1,
      sampleRate: 16_000,
      getChannelData: () => channel,
    }),
    close,
  };
}

async function collect(
  file: File,
  signal = new AbortController().signal,
  resume?: { startIndex: number; startTimestamp: number },
) {
  const chunks = [];
  for await (const chunk of decodeToMonoChunks(file, signal, resume)) chunks.push(chunk);
  return chunks;
}

describe("decodeToMonoChunks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    media.getPrimaryAudioTrack.mockResolvedValue({
      canDecode: vi.fn().mockResolvedValue(true),
    });
    media.samples.mockImplementation(async function* () {
      yield makeSample(0);
    });
  });

  it("streams timestamped mono windows and releases each decoded sample", async () => {
    const sample = makeSample(2.5);
    media.samples.mockImplementation(async function* () {
      yield sample;
    });

    const chunks = await collect(new File(["video"], "sample.mp4", { type: "video/mp4" }));

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.start).toBe(2.5);
    expect(chunks[0]?.end).toBe(3.5);
    expect(chunks[0]?.samples).toHaveLength(16_000);
    expect(sample.close).toHaveBeenCalledOnce();
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("starts decoding at the saved timestamp and preserves the next chunk index", async () => {
    media.samples.mockImplementation(async function* (startTimestamp?: number) {
      yield makeSample(startTimestamp ?? 0);
    });

    const chunks = await collect(
      new File(["video"], "resume.mp4", { type: "video/mp4" }),
      undefined,
      { startIndex: 7, startTimestamp: 10.5 },
    );

    expect(media.samples).toHaveBeenCalledWith(10.5);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.index).toBe(7);
    expect(chunks[0]?.start).toBe(10.5);
    expect(chunks[0]?.end).toBe(11.5);
  });

  it("reports videos without an audio track instead of silently returning empty chunks", async () => {
    media.getPrimaryAudioTrack.mockResolvedValue(null);

    await expect(collect(new File(["video"], "silent.mp4", { type: "video/mp4" }))).rejects.toThrow(
      "Não encontrei uma faixa de áudio neste vídeo.",
    );
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("handles cancellation during input construction before reading the track", async () => {
    const controller = new AbortController();
    media.onInputConstruct.mockImplementation(() => controller.abort());
    const iterator = decodeToMonoChunks(
      new File(["video"], "cancel-during-init.mp4", { type: "video/mp4" }),
      controller.signal,
    );

    await expect(iterator.next()).rejects.toMatchObject({ name: "AbortError" });
    expect(media.getPrimaryAudioTrack).not.toHaveBeenCalled();
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("disposes the media input when the caller cancels decoding", async () => {
    let finishDecode: ((value: boolean) => void) | undefined;
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });
    media.getPrimaryAudioTrack.mockResolvedValue({
      canDecode: () => {
        markStarted?.();
        return new Promise<boolean>((resolve) => {
          finishDecode = resolve;
        });
      },
    });

    const controller = new AbortController();
    const iterator = decodeToMonoChunks(
      new File(["video"], "cancel.mp4", { type: "video/mp4" }),
      controller.signal,
    );
    const pending = iterator.next();
    await started;
    controller.abort();
    finishDecode?.(true);

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(media.dispose).toHaveBeenCalledOnce();
  });
});
