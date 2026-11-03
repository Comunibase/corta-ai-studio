// Browser-only audio helpers. Call only from event handlers / effects.

export const SAMPLE_RATE = 16000;
export const CHUNK_SECONDS = 15;

/** Decode a video/audio file's soundtrack into 16 kHz mono PCM. */
export async function decodeToMono(file: File): Promise<Float32Array> {
  const buf = await file.arrayBuffer();
  const Ctx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new Ctx(1, SAMPLE_RATE, SAMPLE_RATE);
  let audio: AudioBuffer;
  try {
    audio = await ctx.decodeAudioData(buf);
  } catch {
    throw new Error("Não consegui ler o áudio deste vídeo. Tente um arquivo MP4 ou WebM.");
  }
  const len = audio.length;
  const mono = new Float32Array(len);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const data = audio.getChannelData(c);
    for (let i = 0; i < len; i++) mono[i]! += data[i]! / audio.numberOfChannels;
  }
  if (audio.sampleRate === SAMPLE_RATE) return mono;
  // Fallback resample (linear) if the browser decoded at another rate.
  const ratio = audio.sampleRate / SAMPLE_RATE;
  const outLen = Math.floor(len / ratio);
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(i0 + 1, len - 1);
    out[i] = mono[i0]! + (mono[i1]! - mono[i0]!) * (x - i0);
  }
  return out;
}

export type AudioChunk = { index: number; start: number; end: number; samples: Float32Array; silent: boolean };

export function chunkPcm(pcm: Float32Array, seconds = CHUNK_SECONDS): AudioChunk[] {
  const size = seconds * SAMPLE_RATE;
  const chunks: AudioChunk[] = [];
  for (let i = 0, idx = 0; i < pcm.length; i += size, idx++) {
    const samples = pcm.subarray(i, Math.min(i + size, pcm.length));
    if (samples.length < SAMPLE_RATE * 0.5) continue;
    let sum = 0;
    for (let j = 0; j < samples.length; j += 4) sum += samples[j]! * samples[j]!;
    const rms = Math.sqrt(sum / (samples.length / 4));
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
