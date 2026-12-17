import { AudioSampleSink, BlobSource, Input, MP4, QTFF, WEBM } from "mediabunny";

import { audioBufferToMono16k, chunkPcm, SAMPLE_RATE, type AudioChunk } from "./audio";

const MIN_CHUNK_SECONDS = 0.5;
const GAP_TOLERANCE_SECONDS = 0.05;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

function isSilent(samples: Float32Array): boolean {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < samples.length; i += 4) {
    sum += samples[i]! * samples[i]!;
    count++;
  }
  return count === 0 || Math.sqrt(sum / count) < 0.004;
}

/**
 * Converts timestamped PCM pieces into bounded 15-second windows.
 * Discontinuities larger than 50 ms close the current window instead of
 * silently shifting all later transcript timestamps.
 */
export class AudioChunkAssembler {
  private readonly windowSize: number;
  private buffer: Float32Array;
  private frames = 0;
  private start: number | null = null;
  private nextTimestamp: number | null = null;
  private index: number;
  private resumeTimestamp: number | null;

  constructor(seconds = 15, resume: { startIndex?: number; startTimestamp?: number } = {}) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      throw new RangeError("A duração de cada bloco precisa ser maior que zero.");
    }
    this.windowSize = Math.floor(seconds * SAMPLE_RATE);
    if (this.windowSize < 1) throw new RangeError("A duração do bloco é muito pequena.");
    this.buffer = new Float32Array(this.windowSize);
    this.index = resume.startIndex ?? 0;
    this.resumeTimestamp = resume.startTimestamp ?? null;
    this.nextTimestamp = this.resumeTimestamp;
    if (!Number.isInteger(this.index) || this.index < 0) {
      throw new RangeError("O índice inicial do bloco é inválido.");
    }
    if (
      this.resumeTimestamp !== null &&
      (!Number.isFinite(this.resumeTimestamp) || this.resumeTimestamp < 0)
    ) {
      throw new RangeError("O timestamp inicial da retomada é inválido.");
    }
  }

  push(samples: Float32Array, timestamp: number): AudioChunk[] {
    if (!Number.isFinite(timestamp)) throw new RangeError("O áudio contém um timestamp inválido.");
    const output: AudioChunk[] = [];
    let sourceOffset =
      timestamp < 0 ? Math.min(samples.length, Math.ceil(-timestamp * SAMPLE_RATE)) : 0;
    let sourceTime = timestamp + sourceOffset / SAMPLE_RATE;
    if (sourceOffset >= samples.length) return output;

    if (this.frames === 0 && this.nextTimestamp === null) {
      this.start = sourceTime;
      this.nextTimestamp = sourceTime;
    } else {
      const expectedTimestamp = this.nextTimestamp!;
      const delta = sourceTime - expectedTimestamp;
      if (delta > GAP_TOLERANCE_SECONDS) {
        const partial = this.emit();
        if (partial) output.push(partial);
        this.start = sourceTime;
        this.nextTimestamp = sourceTime;
      } else if (delta < 0) {
        sourceOffset += Math.min(samples.length - sourceOffset, Math.ceil(-delta * SAMPLE_RATE));
        sourceTime = timestamp + sourceOffset / SAMPLE_RATE;
      } else if (delta > 0) {
        const gapFrames = Math.round(delta * SAMPLE_RATE);
        const zeros = new Float32Array(gapFrames);
        output.push(...this.append(zeros, 0, zeros.length));
      }
    }

    if (sourceOffset < samples.length) {
      output.push(...this.append(samples, sourceOffset, samples.length - sourceOffset));
    }
    return output;
  }

  flush(): AudioChunk[] {
    const chunk = this.emit();
    return chunk ? [chunk] : [];
  }

  private append(source: Float32Array, offset: number, length: number): AudioChunk[] {
    const output: AudioChunk[] = [];
    let cursor = offset;
    const end = offset + length;
    while (cursor < end) {
      if (this.frames === 0 && this.start === null) {
        this.start = this.nextTimestamp ?? 0;
      }
      const count = Math.min(this.windowSize - this.frames, end - cursor);
      this.buffer.set(source.subarray(cursor, cursor + count), this.frames);
      this.frames += count;
      cursor += count;
      this.nextTimestamp = this.start! + this.frames / SAMPLE_RATE;
      if (this.frames === this.windowSize) {
        const continuation = this.start! + this.frames / SAMPLE_RATE;
        const chunk = this.emit();
        if (chunk) output.push(chunk);
        this.start = continuation;
        this.nextTimestamp = continuation;
      }
    }
    return output;
  }

  private emit(): AudioChunk | null {
    if (this.frames < SAMPLE_RATE * MIN_CHUNK_SECONDS || this.start === null) {
      this.frames = 0;
      this.buffer = new Float32Array(this.windowSize);
      this.start = null;
      this.nextTimestamp = null;
      return null;
    }
    const samples = this.buffer.subarray(0, this.frames);
    const chunk: AudioChunk = {
      index: this.index++,
      start: this.start,
      end: this.start + this.frames / SAMPLE_RATE,
      samples,
      silent: isSilent(samples),
    };
    this.frames = 0;
    this.buffer = new Float32Array(this.windowSize);
    this.start = null;
    this.nextTimestamp = null;
    return chunk;
  }
}

/**
 * Reads a File lazily with Mediabunny and yields small mono/16 kHz PCM windows.
 * Only the current audio sample and current 15-second window are retained.
 */
export type AudioDecodeResume = { startIndex: number; startTimestamp: number };

export async function* decodeToMonoChunks(
  file: File,
  signal?: AbortSignal,
  resume?: AudioDecodeResume,
  chunkSeconds = 15,
): AsyncGenerator<AudioChunk> {
  throwIfAborted(signal);
  let input: Input | null = null;
  let yielded = false;
  let fallbackAttempted = false;
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    input?.dispose();
  };

  try {
    input = new Input({ source: new BlobSource(file), formats: [MP4, QTFF, WEBM] });
    const onAbort = () => dispose();
    signal?.addEventListener("abort", onAbort, { once: true });
    try {
      throwIfAborted(signal);
      const track = await input.getPrimaryAudioTrack();
      throwIfAborted(signal);
      if (!track) throw new Error("Não encontrei uma faixa de áudio neste vídeo.");
      const canDecode = await track.canDecode();
      throwIfAborted(signal);
      if (!canDecode) {
        // Compatibility fallback for browsers/codecs not supported by WebCodecs.
        fallbackAttempted = true;
        const pcm = await import("./audio").then(({ decodeToMono }) => decodeToMono(file, signal));
        for (const chunk of chunkPcm(pcm, chunkSeconds)) {
          throwIfAborted(signal);
          yielded = true;
          yield chunk;
        }
        return;
      }

      const sink = new AudioSampleSink(track);
      const assembler = new AudioChunkAssembler(chunkSeconds, resume);
      for await (const sample of sink.samples(resume?.startTimestamp)) {
        throwIfAborted(signal);
        try {
          const mono = audioBufferToMono16k(sample.toAudioBuffer());
          for (const chunk of assembler.push(mono, sample.timestamp)) {
            throwIfAborted(signal);
            yielded = true;
            yield chunk;
          }
        } finally {
          sample.close();
        }
      }
      for (const chunk of assembler.flush()) {
        throwIfAborted(signal);
        yielded = true;
        yield chunk;
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  } catch (error) {
    if (signal?.aborted || (error as Error)?.name === "AbortError") {
      throw new DOMException("Aborted", "AbortError");
    }
    if (
      error instanceof Error &&
      error.message === "Não encontrei uma faixa de áudio neste vídeo."
    ) {
      throw error;
    }
    // If demuxing/decoding fails before any output, retain the previous browser decoder.
    if (!yielded && !fallbackAttempted) {
      fallbackAttempted = true;
      const pcm = await import("./audio").then(({ decodeToMono }) => decodeToMono(file, signal));
      for (const chunk of chunkPcm(pcm, chunkSeconds)) {
        throwIfAborted(signal);
        yield chunk;
      }
      return;
    }
    throw error;
  } finally {
    dispose();
  }
}
