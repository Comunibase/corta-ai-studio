import type { Segment } from "./clips";
import type { CapturedVideoFrame } from "./video-frames";

export type TimedVisualEvidence = {
  index: number;
  time: number;
  mimeType: "image/jpeg";
  width: number;
  height: number;
  blob: Blob;
  nearbySpeech: Array<{ start: number; end: number; text: string }>;
};

export type TimedAudioEvidence = {
  index: number;
  start: number;
  end: number;
  mimeType: "audio/wav";
  blob: Blob;
};

export type MultimodalAnalysisInput = {
  duration: number;
  transcript: Array<{ start: number; end: number; text: string }>;
  frames: TimedVisualEvidence[];
  audio?: TimedAudioEvidence[];
};

/**
 * Align already-captured local frames with transcript passages.
 * This only assembles an in-memory request package; it never sends or persists
 * media. Provider adapters must be implemented separately and explicitly.
 */
export function buildMultimodalAnalysisInput(
  duration: number,
  segments: Segment[],
  frames: CapturedVideoFrame[],
  contextWindowSeconds = 2,
  audioEvidence: TimedAudioEvidence[] = [],
): MultimodalAnalysisInput {
  if (!Number.isFinite(duration) || duration <= 0 || duration > 60 * 60) {
    throw new RangeError("Duração inválida para preparar a análise multimodal.");
  }
  if (!Number.isFinite(contextWindowSeconds) || contextWindowSeconds < 0 || contextWindowSeconds > 15) {
    throw new RangeError("A janela de contexto deve ficar entre 0 e 15 segundos.");
  }
  if (!Array.isArray(segments) || !Array.isArray(frames) || frames.length === 0 || frames.length > 180) {
    throw new RangeError("A análise precisa de transcrição válida e de 1 a 180 quadros.");
  }

  const transcript = segments.map((segment, index) => {
    if (
      !Number.isFinite(segment.start) ||
      !Number.isFinite(segment.end) ||
      segment.start < 0 ||
      segment.end <= segment.start ||
      segment.end > duration ||
      typeof segment.text !== "string" ||
      !segment.text.trim()
    ) {
      throw new RangeError(`Trecho de transcrição inválido na posição ${index}.`);
    }
    return { start: segment.start, end: segment.end, text: segment.text.trim() };
  });

  const orderedFrames = [...frames].sort((a, b) => a.time - b.time);
  const seenIndexes = new Set<number>();
  const normalizedFrames = orderedFrames.map((frame, index) => {
    if (
      !Number.isInteger(frame.index) ||
      frame.index < 0 ||
      seenIndexes.has(frame.index) ||
      !Number.isFinite(frame.time) ||
      frame.time < 0 ||
      frame.time > duration ||
      !(frame.blob instanceof Blob) ||
      frame.blob.type !== "image/jpeg" ||
      frame.blob.size <= 0 ||
      frame.mimeType !== "image/jpeg" ||
      !Number.isInteger(frame.width) ||
      !Number.isInteger(frame.height) ||
      frame.width <= 0 ||
      frame.height <= 0
    ) {
      throw new RangeError(`Quadro visual inválido na posição ${index}.`);
    }
    seenIndexes.add(frame.index);
    return {
      index: frame.index,
      time: frame.time,
      mimeType: frame.mimeType,
      width: frame.width,
      height: frame.height,
      blob: frame.blob,
      nearbySpeech: transcript.filter((segment) =>
        segment.end >= frame.time - contextWindowSeconds &&
        segment.start <= frame.time + contextWindowSeconds
      ),
    };
  });

  if (!Array.isArray(audioEvidence) || audioEvidence.length > 8) {
    throw new RangeError("A análise aceita no máximo 8 amostras de áudio.");
  }
  const seenAudioIndexes = new Set<number>();
  let totalAudioBytes = 0;
  const normalizedAudio = [...audioEvidence].sort((a, b) => a.start - b.start).map((audio, index) => {
    if (
      !Number.isInteger(audio.index) ||
      audio.index < 0 ||
      seenAudioIndexes.has(audio.index) ||
      !Number.isFinite(audio.start) ||
      !Number.isFinite(audio.end) ||
      audio.start < 0 ||
      audio.end <= audio.start ||
      audio.end > duration ||
      audio.end - audio.start > 12 ||
      audio.mimeType !== "audio/wav" ||
      !(audio.blob instanceof Blob) ||
      audio.blob.type !== "audio/wav" ||
      audio.blob.size < 44
    ) {
      throw new RangeError(`Amostra de áudio inválida na posição ${index}.`);
    }
    seenAudioIndexes.add(audio.index);
    totalAudioBytes += audio.blob.size;
    if (totalAudioBytes > 4 * 1024 * 1024) {
      throw new RangeError("As amostras de áudio ultrapassaram o limite de 4 MiB.");
    }
    return { index: audio.index, start: audio.start, end: audio.end, mimeType: audio.mimeType, blob: audio.blob };
  });

  return { duration, transcript, frames: normalizedFrames, audio: normalizedAudio };
}
