import type { HookSegment, TimedWord } from "./clips";

/** Trecho mantido da limpeza, em tempo absoluto do vídeo-fonte. */
export type KeepRange = { start: number; end: number };

/** Limpeza de um corte; ausente em projetos antigos. Desligada, guarda os trechos. */
export type ClipCleanup = {
  enabled: boolean;
  removeFillers: boolean;
  keepRanges: KeepRange[];
};

export type PlaybackSegment = KeepRange & { kind: "hook" | "main" };

export const CLEANUP_PAUSE_THRESHOLD_SECONDS = 0.55;
export const CLEANUP_BREATH_SECONDS = 0.22;
const MAX_KEEP_RANGES = 1000;
const EPSILON = 0.001;

const roundMs = (value: number) => Math.round(value * 1000) / 1000;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^\p{L}]/gu, "");
}

/**
 * Vício de fala conservador: hesitações alongadas sempre; "hum"/"tipo" só
 * quando isolados entre pausas, para não comer palavra de verdade.
 */
export function isFillerWord(word: string, prevGap: number, nextGap: number): boolean {
  const normalized = normalizeWord(word);
  if (/^(é{2,}|ã{2,}|é+h+|ã+h+|h+m{2,})$/u.test(normalized)) return true;
  if (normalized === "hum") return prevGap >= 0.3 && nextGap >= 0.3;
  if (normalized === "tipo") return prevGap >= 0.35 && nextGap >= 0.35;
  return false;
}

export type DetectKeepRangesOptions = {
  pauseThresholdSeconds?: number;
  breathSeconds?: number;
  removeFillers?: boolean;
};

/**
 * Detecta os trechos mantidos a partir dos timestamps das palavras do corte.
 * Pausa acima do limiar vira um respiro total de `breathSeconds` (metade de
 * cada lado); as bordas do corte também são aparadas deixando o respiro.
 * Sem fala detectada, devolve [] (a limpeza não pode ser ativada).
 */
export function detectKeepRanges(
  words: TimedWord[],
  clipStart: number,
  clipEnd: number,
  options: DetectKeepRangesOptions = {},
): KeepRange[] {
  if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) return [];
  const threshold = options.pauseThresholdSeconds ?? CLEANUP_PAUSE_THRESHOLD_SECONDS;
  const breath = options.breathSeconds ?? CLEANUP_BREATH_SECONDS;
  const removeFillers = options.removeFillers ?? true;
  const clipped = words
    .filter(
      (word) =>
        Number.isFinite(word.start) &&
        Number.isFinite(word.end) &&
        word.end > clipStart &&
        word.start < clipEnd,
    )
    .map((word) => ({
      word: word.word,
      start: Math.max(clipStart, word.start),
      end: Math.min(clipEnd, word.end),
    }))
    .filter((word) => word.end > word.start)
    .sort((a, b) => a.start - b.start || a.end - b.end);
  const ranges: KeepRange[] = [];
  let rangeStart: number | null = null;
  let prevSpeech: { start: number; end: number } | null = null;
  let fillerSpan: KeepRange | null = null;
  clipped.forEach((word, index) => {
    const prev = clipped[index - 1];
    const next = clipped[index + 1];
    const prevGap = prev ? word.start - prev.end : word.start - clipStart;
    const nextGap = next ? next.start - word.end : clipEnd - word.end;
    if (removeFillers && isFillerWord(word.word, prevGap, nextGap)) {
      fillerSpan = fillerSpan
        ? { start: fillerSpan.start, end: Math.max(fillerSpan.end, word.end) }
        : { start: word.start, end: word.end };
      return;
    }
    const currentStart = rangeStart; const previousSpeech = prevSpeech; if (currentStart === null || !previousSpeech) {
      rangeStart = Math.max(clipStart, word.start - breath, fillerSpan?.end ?? -Infinity);
    } else if (word.start - previousSpeech.end > threshold || fillerSpan) {
      const end = Math.min(
        clipEnd,
        previousSpeech.end + breath / 2,
        fillerSpan?.start ?? word.start - breath / 2,
      );
      if (end > currentStart) ranges.push({ start: currentStart, end });
      rangeStart = Math.max(clipStart, word.start - breath / 2, fillerSpan?.end ?? -Infinity);
    }
    prevSpeech = word;
    fillerSpan = null;
  });
  const currentStart = rangeStart as number | null; const finalSpeech = prevSpeech as { start: number; end: number } | null; if (currentStart !== null && finalSpeech) {
    const end = Math.min(clipEnd, finalSpeech.end + breath);
    if (end > currentStart) ranges.push({ start: currentStart, end });
  }
  const merged: KeepRange[] = [];
  for (const range of ranges) {
    const rounded = { start: roundMs(range.start), end: roundMs(range.end) };
    if (rounded.end - rounded.start < 0.01) continue;
    const last = merged[merged.length - 1];
    if (last && rounded.start <= last.end + EPSILON) last.end = Math.max(last.end, rounded.end);
    else merged.push(rounded);
  }
  return merged;
}

export function keepRangesDuration(ranges: KeepRange[]): number {
  return ranges.reduce((total, range) => total + Math.max(0, range.end - range.start), 0);
}

export function cleanupRemovedSeconds(
  clipStart: number,
  clipEnd: number,
  ranges: KeepRange[],
): number {
  return Math.max(0, clipEnd - clipStart - keepRangesDuration(ranges));
}

/** Tempo absoluto -> tempo limpo. Num trecho removido, cai no fim do trecho anterior. */
export function absoluteToCleanTime(absolute: number, ranges: KeepRange[]): number {
  let elapsed = 0;
  for (const range of ranges) {
    if (absolute <= range.start) return elapsed;
    if (absolute < range.end) return elapsed + (absolute - range.start);
    elapsed += range.end - range.start;
  }
  return elapsed;
}

/** Tempo limpo -> tempo absoluto (clampado à duração limpa). */
export function cleanToAbsoluteTime(clean: number, ranges: KeepRange[]): number {
  if (ranges.length === 0) return 0;
  let remaining = Math.min(Math.max(0, clean), keepRangesDuration(ranges));
  for (const range of ranges) {
    const duration = range.end - range.start;
    if (remaining <= duration) return range.start + remaining;
    remaining -= duration;
  }
  return ranges.at(-1)?.end ?? 0;
}

/** Trecho mantido que contém `absolute`, ou o próximo; null depois do último. */
export function snapToKeepRanges(
  absolute: number,
  ranges: KeepRange[],
): { time: number; index: number } | null {
  for (let index = 0; index < ranges.length; index += 1) {
    const range = ranges[index];
    if (range && absolute < range.end) return { time: Math.max(absolute, range.start), index };
  }
  return null;
}

/** Valida trechos vindos de projeto salvo; undefined se qualquer um for inválido. */
export function validateKeepRanges(
  value: unknown,
  clipStart: number,
  clipEnd: number,
): KeepRange[] | undefined {
  if (!Array.isArray(value) || value.length > MAX_KEEP_RANGES) return undefined;
  const ranges: KeepRange[] = [];
  for (const item of value) {
    if (!isRecord(item)) return undefined;
    const { start, end } = item;
    if (typeof start !== "number" || typeof end !== "number") return undefined;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return undefined;
    if (start < clipStart - 0.01 || end > clipEnd + 0.01 || end <= start) return undefined;
    const clamped = {
      start: roundMs(Math.max(clipStart, start)),
      end: roundMs(Math.min(clipEnd, end)),
    };
    if (clamped.end <= clamped.start) return undefined;
    const last = ranges[ranges.length - 1];
    if (last && clamped.start < last.end - EPSILON) return undefined;
    ranges.push(clamped);
  }
  return ranges;
}

/**
 * Valida a limpeza salva. Limpeza ativa sem trechos válidos é descartada
 * (volta ao corte original) em vez de derrubar o projeto inteiro.
 */
export function validateClipCleanup(
  value: unknown,
  clipStart: number,
  clipEnd: number,
): ClipCleanup | undefined {
  if (!isRecord(value) || typeof value["enabled"] !== "boolean") return undefined;
  if (value["removeFillers"] !== undefined && typeof value["removeFillers"] !== "boolean") {
    return undefined;
  }
  const keepRanges = validateKeepRanges(value["keepRanges"] ?? [], clipStart, clipEnd);
  if (!keepRanges) return undefined;
  if (value["enabled"] && keepRanges.length === 0) return undefined;
  return {
    enabled: value["enabled"],
    removeFillers: value["removeFillers"] ?? true,
    keepRanges,
  };
}

/** Trechos mantidos se a limpeza está ativa e válida para este corte. */
export function activeCleanupRanges(
  cleanup: ClipCleanup | undefined,
  clipStart: number,
  clipEnd: number,
): KeepRange[] | undefined {
  if (!cleanup?.enabled) return undefined;
  const ranges = validateKeepRanges(cleanup.keepRanges, clipStart, clipEnd);
  return ranges && ranges.length > 0 ? ranges : undefined;
}

/**
 * Sequência de reprodução/exportação: trecho gancho primeiro (se houver),
 * depois os trechos mantidos da limpeza ou o corte inteiro.
 */
/** Remapeia legendas (tempo absoluto) para o tempo limpo, descartando as removidas. */ export function remapCaptionCues<T extends { start: number; end: number }>(cues: T[], ranges: KeepRange[]): T[] { return cues.filter((cue) => ranges.some((range) => cue.end > range.start && cue.start < range.end)).map((cue) => ({ ...cue, start: roundMs(absoluteToCleanTime(cue.start, ranges)), end: roundMs(absoluteToCleanTime(cue.end, ranges)) })).filter((cue) => cue.end > cue.start); } export function buildPlaybackSegments(input: {
  start: number;
  end: number;
  hookSegment?: HookSegment | undefined;
  cleanup?: ClipCleanup | undefined;
}): PlaybackSegment[] {
  const segments: PlaybackSegment[] = [];
  if (input.hookSegment) segments.push({ ...input.hookSegment, kind: "hook" });
  if (input.cleanup?.enabled) {
    const ranges = validateKeepRanges(input.cleanup.keepRanges, input.start, input.end);
    if (!ranges || ranges.length === 0) {
      throw new Error("Limpeza de silêncios inválida para este corte.");
    }
    segments.push(...ranges.map((range) => ({ ...range, kind: "main" as const })));
  } else {
    segments.push({ start: input.start, end: input.end, kind: "main" });
  }
  return segments;
}

export function playbackDuration(segments: PlaybackSegment[]): number {
  return keepRangesDuration(segments);
}

/** Tempo decorrido na sequência até `absolute` dentro do segmento `index`. */
export function playbackElapsed(
  segments: PlaybackSegment[],
  index: number,
  absolute: number,
): number {
  const clampedIndex = Math.min(Math.max(0, index), Math.max(0, segments.length - 1));
  let elapsed = 0;
  elapsed = segments.slice(0, clampedIndex).reduce((sum, s) => sum + (s.end - s.start), 0);
  const segment = segments[clampedIndex];
  if (!segment) return 0;
  return elapsed + Math.min(Math.max(0, absolute - segment.start), segment.end - segment.start);
}
