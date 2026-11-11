import type { CaptionCue } from "./clips";

function toSrtTimestamp(seconds: number): string {
  const milliseconds = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  const wholeSeconds = Math.floor((milliseconds % 60_000) / 1000);
  const fraction = milliseconds % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")},${String(fraction).padStart(3, "0")}`;
}

export function captionsToSrt(cues: CaptionCue[], clipStart: number, clipEnd: number): string {
  if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipStart < 0 || clipEnd <= clipStart) return "";
  const entries = cues
    .filter((cue) => cue && Number.isFinite(cue.start) && Number.isFinite(cue.end) && cue.end > cue.start && typeof cue.text === "string" && cue.text.trim())
    .filter((cue) => cue.end > clipStart && cue.start < clipEnd)
    .sort((a, b) => a.start - b.start)
    .flatMap((cue) => {
      const start = Math.max(clipStart, cue.start) - clipStart;
      const end = Math.min(clipEnd, cue.end) - clipStart;
      const text = cue.text.trim().replace(/\r\n?/g, "\n");
      return end > start ? [{ start, end, text }] : [];
    });
  return entries.map((cue, index) => `${index + 1}\n${toSrtTimestamp(cue.start)} --> ${toSrtTimestamp(cue.end)}\n${cue.text}`).join("\n\n") + (entries.length ? "\n" : "");
}
