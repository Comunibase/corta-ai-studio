import { AudioSampleSink, BlobSource, Input, MP4, QTFF, WEBM } from "mediabunny";

import { audioBufferToMono16k, encodeWav, SAMPLE_RATE } from "./audio";

export type CapturedAudioEvidence = {
  index: number;
  start: number;
  end: number;
  mimeType: "audio/wav";
  blob: Blob;
};

export type CaptureAudioEvidenceOptions = {
  maxSamples?: number;
  sampleSeconds?: number;
  maxTotalBytes?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
};

const DEFAULT_MAX_SAMPLES = 8;
const DEFAULT_SAMPLE_SECONDS = 8;
const DEFAULT_MAX_TOTAL_BYTES = 4 * 1024 * 1024;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

/**
 * Capture a small set of timestamped WAV excerpts from a local video.
 * The helper keeps only one excerpt and one decoded sample in memory at a time;
 * it never uploads or persists the original video or the extracted audio.
 */
export async function captureAudioEvidence(
  file: File,
  duration: number,
  options: CaptureAudioEvidenceOptions = {},
): Promise<CapturedAudioEvidence[]> {
  const {
    maxSamples = DEFAULT_MAX_SAMPLES,
    sampleSeconds = DEFAULT_SAMPLE_SECONDS,
    maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES,
    signal,
    onProgress,
  } = options;

  if (!(file instanceof File) || file.size <= 0 || !file.type.startsWith("video/")) {
    throw new TypeError("Selecione um arquivo de vídeo válido.");
  }
  if (!Number.isFinite(duration) || duration <= 0 || duration > 30 * 60) {
    throw new RangeError("A duração do vídeo precisa ficar entre 0 e 30 minutos.");
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > DEFAULT_MAX_SAMPLES) {
    throw new RangeError("A quantidade de amostras de áudio deve ficar entre 1 e 8.");
  }
  if (!Number.isFinite(sampleSeconds) || sampleSeconds < 2 || sampleSeconds > 12) {
    throw new RangeError("Cada amostra de áudio deve ter entre 2 e 12 segundos.");
  }
  if (!Number.isSafeInteger(maxTotalBytes) || maxTotalBytes < 1024 || maxTotalBytes > DEFAULT_MAX_TOTAL_BYTES) {
    throw new RangeError("O limite total de áudio é inválido.");
  }

  throwIfAborted(signal);
  let input: Input | null = null;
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
      if (!(await track.canDecode())) {
        throw new Error("Este navegador não consegue extrair amostras de áudio deste codec.");
      }
      throwIfAborted(signal);

      const sampleCount = Math.min(maxSamples, Math.max(1, Math.ceil(duration / (sampleSeconds * 2))));
      const windowDuration = Math.min(sampleSeconds, duration);
      const sink = new AudioSampleSink(track);
      const evidence: CapturedAudioEvidence[] = [];
      let totalBytes = 0;

      for (let index = 0; index < sampleCount; index++) {
        throwIfAborted(signal);
        const center = duration * ((index + 0.5) / sampleCount);
        const start = Math.max(0, Math.min(duration - windowDuration, center - windowDuration / 2));
        const end = Math.min(duration, start + windowDuration);
        const pcm = new Float32Array(Math.ceil((end - start) * SAMPLE_RATE));
        let decodedSamples = 0;

        for await (const sample of sink.samples(start, end)) {
          decodedSamples++;
          throwIfAborted(signal);
          try {
            if (!Number.isFinite(sample.timestamp)) {
              throw new RangeError("A amostra de áudio contém um timestamp inválido.");
            }
            const mono = audioBufferToMono16k(sample.toAudioBuffer());
            const sourceOffset = Math.min(mono.length, Math.max(0, Math.ceil((start - sample.timestamp) * SAMPLE_RATE)));
            const destinationOffset = Math.max(0, Math.round((sample.timestamp - start) * SAMPLE_RATE));
            const count = Math.min(mono.length - sourceOffset, pcm.length - destinationOffset);
            if (count > 0) pcm.set(mono.subarray(sourceOffset, sourceOffset + count), destinationOffset);
          } finally {
            sample.close();
          }
        }

        throwIfAborted(signal);
        if (decodedSamples === 0) {
          onProgress?.(index + 1, sampleCount);
          continue;
        }
        const blob = encodeWav(pcm);
        totalBytes += blob.size;
        if (totalBytes > maxTotalBytes) {
          throw new RangeError("As amostras de áudio ultrapassaram o limite de envio.");
        }
        evidence.push({ index, start, end, mimeType: "audio/wav", blob });
        onProgress?.(index + 1, sampleCount);
      }

      if (evidence.length === 0) {
        throw new Error("Não encontrei amostras de áudio nos intervalos selecionados.");
      }
      return evidence;
    } finally {
      signal?.removeEventListener("abort", onAbort);
    }
  } catch (error) {
    if (signal?.aborted || (error as Error)?.name === "AbortError") {
      throw new DOMException("Aborted", "AbortError");
    }
    throw error;
  } finally {
    dispose();
  }
}
