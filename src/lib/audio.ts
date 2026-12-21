// Browser-only audio helpers. Call only from event handlers / effects.

export const SAMPLE_RATE = 16000;
export const CHUNK_SECONDS = 15;
// Passo 67: motor local usa bloco de 30s (janela cheia do Whisper);
// Groq/servidor seguem em 15s.
export const MOTOR_CHUNK_SECONDS = 30;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

/**
 * Mix and resample an AudioBuffer without allocating an intermediate full-length
 * mono buffer. This matters for long recordings when the browser decoded at a
 * rate other than 16 kHz.
 */
export function audioBufferToMono16k(
  audio: Pick<AudioBuffer, "length" | "numberOfChannels" | "sampleRate" | "getChannelData">,
): Float32Array {
  if (
    !Number.isFinite(audio.sampleRate) ||
    audio.sampleRate <= 0 ||
    audio.length <= 0 ||
    audio.numberOfChannels <= 0
  ) {
    throw new RangeError("O áudio decodificado possui parâmetros inválidos.");
  }

  const ratio = audio.sampleRate / SAMPLE_RATE;
  const outputLength =
    audio.sampleRate === SAMPLE_RATE ? audio.length : Math.floor(audio.length / ratio);
  const output = new Float32Array(outputLength);
  const channels = Array.from({ length: audio.numberOfChannels }, (_, channel) =>
    audio.getChannelData(channel),
  );

  const sampleAt = (index: number) => {
    let mixed = 0;
    for (const channel of channels) mixed += channel[index]! / audio.numberOfChannels;
    return mixed;
  };

  if (audio.sampleRate === SAMPLE_RATE) {
    for (let i = 0; i < outputLength; i++) output[i] = sampleAt(i);
    return output;
  }

  for (let i = 0; i < outputLength; i++) {
    const position = i * ratio;
    const left = Math.floor(position);
    const right = Math.min(left + 1, audio.length - 1);
    const fraction = position - left;
    output[i] = sampleAt(left) + (sampleAt(right) - sampleAt(left)) * fraction;
  }
  return output;
}

/** Decode a video/audio file's soundtrack into 16 kHz mono PCM. */
export async function decodeToMono(file: File, signal?: AbortSignal): Promise<Float32Array> {
  throwIfAborted(signal);
  const buf = await file.arrayBuffer();
  throwIfAborted(signal);
  const Ctx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new Ctx(1, SAMPLE_RATE, SAMPLE_RATE);
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(buf);
  } catch {
    throwIfAborted(signal);
    throw new Error("Não consegui ler o áudio deste vídeo. Tente um arquivo MP4 ou WebM.");
  }
  throwIfAborted(signal);
  return audioBufferToMono16k(audio);
}

export type AudioChunk = {
  index: number;
  start: number;
  end: number;
  samples: Float32Array;
  silent: boolean;
};

export function chunkPcm(pcm: Float32Array, seconds = CHUNK_SECONDS): AudioChunk[] {
  if (!Number.isFinite(seconds) || seconds <= 0) {
    throw new RangeError("A duração de cada bloco precisa ser maior que zero.");
  }
  const size = Math.floor(seconds * SAMPLE_RATE);
  if (size < 1) throw new RangeError("A duração do bloco é muito pequena.");
  const chunks: AudioChunk[] = [];
  for (let i = 0, idx = 0; i < pcm.length; i += size, idx++) {
    const samples = pcm.subarray(i, Math.min(i + size, pcm.length));
    if (samples.length < SAMPLE_RATE * 0.5) continue;
    let sum = 0;
    let count = 0;
    for (let j = 0; j < samples.length; j += 4) {
      sum += samples[j]! * samples[j]!;
      count++;
    }
    const rms = Math.sqrt(sum / count);
    chunks.push({
      index: idx,
      start: i / SAMPLE_RATE,
      end: (i + samples.length) / SAMPLE_RATE,
      samples,
      silent: rms < 0.004,
    });
  }
  return chunks;
}

export function encodeWav(samples: Float32Array, sampleRate = SAMPLE_RATE): Blob {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError("A frequência de amostragem precisa ser maior que zero.");
  }
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  const write = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples.length * 2, true);
  let o = 44;
  for (let i = 0; i < samples.length; i++, o += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
