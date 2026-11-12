import type { CropKeyframe } from "./clips";

type CropEasing = NonNullable<CropKeyframe["easing"]>;

function applyCropEasing(progress: number, easing: CropEasing = "linear"): number {
  const t = Math.max(0, Math.min(1, progress));
  if (easing === "hold") return t >= 1 ? 1 : 0;
  if (easing === "ease-in-out") return t * t * (3 - 2 * t);
  return t;
}

export function getCropXAtTime(keyframes: CropKeyframe[], time: number, fallback = 50, clipStart = 0): number {
  const base = Number.isFinite(fallback) ? Math.min(100, Math.max(0, fallback)) : 50;
  if (!Number.isFinite(time) || keyframes.length === 0) return base;
  const sorted = [...keyframes].sort((a, b) => a.at - b.at);
  const first = sorted[0]!;
  if (time <= first.at) {
    if (first.at <= clipStart) return first.x;
    const progress = applyCropEasing((time - clipStart) / (first.at - clipStart), first.easing);
    return base + (first.x - base) * progress;
  }
  const last = sorted[sorted.length - 1]!;
  if (time >= last.at) return last.x;
  for (let index = 1; index < sorted.length; index++) {
    const right = sorted[index]!;
    const left = sorted[index - 1]!;
    if (time <= right.at) {
      const progress = applyCropEasing((time - left.at) / (right.at - left.at), right.easing);
      return left.x + (right.x - left.x) * progress;
    }
  }
  return last.x;
}

export function validateCropKeyframes(keyframes: CropKeyframe[], maxTime?: number, minTime = 0): void {
  if (!Array.isArray(keyframes) || keyframes.length > 20) throw new RangeError("Cada corte pode ter até 20 keyframes de enquadramento.");
  if (!Number.isFinite(minTime) || minTime < 0 || (maxTime !== undefined && (!Number.isFinite(maxTime) || maxTime < minTime))) {
    throw new TypeError("Intervalo de keyframes de enquadramento inválido.");
  }
  const times = new Set<number>();
  for (const frame of keyframes) {
    if (!frame || !Number.isFinite(frame.at) || frame.at < minTime ||
        (maxTime !== undefined && frame.at > maxTime) ||
        !Number.isFinite(frame.x) || frame.x < 0 || frame.x > 100 || times.has(frame.at) ||
        (frame.easing !== undefined && !["linear", "ease-in-out", "hold"].includes(frame.easing))) {
      throw new TypeError("Keyframe de enquadramento inválido.");
    }
    times.add(frame.at);
  }
}
