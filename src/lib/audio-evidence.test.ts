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
    samples(start?: number, end?: number) {
      return media.samples(start, end);
    }
  },
}));

import { captureAudioEvidence } from "./audio-evidence";

function makeSample(timestamp: number) {
  const channel = new Float32Array(16_000).fill(0.1);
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

describe("captureAudioEvidence", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    media.getPrimaryAudioTrack.mockResolvedValue({ canDecode: vi.fn().mockResolvedValue(true) });
    media.samples.mockImplementation(async function* (start?: number) {
      yield makeSample(start ?? 0);
    });
  });

  it("captures bounded timestamped WAV excerpts without uploading the source video", async () => {
    const progress = vi.fn();
    const evidence = await captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
      { maxSamples: 2, sampleSeconds: 2, onProgress: progress },
    );

    expect(evidence).toHaveLength(2);
    expect(evidence[0]?.mimeType).toBe("audio/wav");
    expect(evidence[0]?.blob.type).toBe("audio/wav");
    expect(evidence[0]?.blob.size).toBe(44 + 2 * 16_000 * 2);
    expect(media.samples).toHaveBeenCalledTimes(2);
    expect(media.dispose).toHaveBeenCalledOnce();
    expect(progress).toHaveBeenCalledTimes(2);
  });

  it("avoids redundant overlapping windows for short videos", async () => {
    const evidence = await captureAudioEvidence(
      new File(["video"], "short.mp4", { type: "video/mp4" }),
      9,
      { sampleSeconds: 8 },
    );
    expect(evidence).toHaveLength(1);
    expect(evidence[0]?.start).toBe(0.5);
    expect(evidence[0]?.end).toBe(8.5);
  });

  it("rejects invalid sample timestamps and releases the sample", async () => {
    const sample = makeSample(Number.NaN);
    media.samples.mockImplementation(async function* () {
      yield sample;
    });
    await expect(captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
      { maxSamples: 1 },
    )).rejects.toThrow(/timestamp inválido/);
    expect(sample.close).toHaveBeenCalledOnce();
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("rejects videos with no decoded samples in the selected windows", async () => {
    media.samples.mockImplementation(async function* () {});
    await expect(captureAudioEvidence(
      new File(["video"], "no-audio.mp4", { type: "video/mp4" }),
      60,
      { maxSamples: 1 },
    )).rejects.toThrow(/Não encontrei amostras de áudio/);
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("rejects unsupported codecs and invalid sampling limits", async () => {
    media.getPrimaryAudioTrack.mockResolvedValue({ canDecode: vi.fn().mockResolvedValue(false) });
    await expect(captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
    )).rejects.toThrow(/não consegue extrair/);

    await expect(captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
      { maxSamples: 9 },
    )).rejects.toThrow(/entre 1 e 8/);
  });

  it("handles cancellation between input creation and abort-listener registration", async () => {
    const controller = new AbortController();
    media.onInputConstruct.mockImplementation(() => controller.abort());

    await expect(captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
      { signal: controller.signal },
    )).rejects.toMatchObject({ name: "AbortError" });

    expect(media.getPrimaryAudioTrack).not.toHaveBeenCalled();
    expect(media.dispose).toHaveBeenCalledOnce();
  });

  it("disposes the media input when extraction is cancelled", async () => {
    let markStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    media.samples.mockImplementation(async function* (start?: number) {
      markStarted?.();
      yield makeSample(start ?? 0);
    });

    const controller = new AbortController();
    const pending = captureAudioEvidence(
      new File(["video"], "source.mp4", { type: "video/mp4" }),
      60,
      { signal: controller.signal, maxSamples: 1 },
    );
    await started;
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(media.dispose).toHaveBeenCalledOnce();
  });
});
