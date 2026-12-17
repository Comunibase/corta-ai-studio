import type { TimedWord } from "./clips";

export function getActiveCaptionWordIndex(words: TimedWord[], time: number): number {
  if (!Number.isFinite(time)) return -1;
  return words.findIndex((word) => time >= word.start && time < word.end);
}

export function getCaptionPopScale(cueStart: number, time: number): number {
  if (!Number.isFinite(cueStart) || !Number.isFinite(time)) return 1;
  return Math.min(1, 0.88 + Math.max(0, time - cueStart) / 0.18 * 0.12);
}
