import { effectFilterCss } from "./video-effects";
import type { VideoAdjust } from "./clips";

export type SceneSegment = {
  id: string;
  start: number;
  end: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
};

export type SceneAdjust = Pick<SceneSegment, "zoom" | "offsetX" | "offsetY">;
export const MIN_SCENE_SECONDS = 1;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const finite = (v: unknown, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) ? v : fallback;

export function normalizeSceneAdjust(value: Partial<SceneAdjust> | undefined): SceneAdjust {
  return {
    zoom: clamp(finite(value?.zoom, 1), 1, 2.5),
    offsetX: clamp(finite(value?.offsetX, 0), -50, 50),
    offsetY: clamp(finite(value?.offsetY, 0), -50, 50),
  };
}
export const sceneId = (start: number) => `cena-${Math.round(start * 1000)}`;

export function buildScenes(start: number, end: number, boundaries: number[], base: SceneAdjust, existing: SceneSegment[] = []): SceneSegment[] {
  const points = [start, ...boundaries.filter((b) => b > start + MIN_SCENE_SECONDS && b < end - MIN_SCENE_SECONDS).sort((a, b) => a - b), end];
  const unique: number[] = []; for (const p of points) { if (!unique.length || p - (unique[unique.length - 1] ?? p) >= MIN_SCENE_SECONDS) unique.push(p); }
  if (unique[unique.length - 1] !== end) { if (unique.length > 1 && end - (unique[unique.length - 1] ?? start) < MIN_SCENE_SECONDS) unique[unique.length - 1] = end; else unique.push(end); }
  return unique.slice(0, -1).map((sceneStart, i) => {
    const sceneEnd = unique[i + 1] ?? end;
    const previous = existing.find((s) => Math.abs(s.start - sceneStart) < 0.05);
    return { id: sceneId(sceneStart), start: sceneStart, end: sceneEnd, ...normalizeSceneAdjust(previous ?? base) };
  });
}

export function normalizeScenes(value: unknown, start: number, end: number, base: SceneAdjust): SceneSegment[] {
  if (!Array.isArray(value) || value.length === 0) return buildScenes(start, end, [], base);
  const scenes = value
    .filter((s): s is Partial<SceneSegment> => !!s && typeof s === "object")
    .map((s) => ({ id: typeof s.id === "string" && s.id ? s.id : sceneId(finite(s.start, start)), start: clamp(finite(s.start, start), start, end), end: clamp(finite(s.end, end), start, end), ...normalizeSceneAdjust(s) }))
    .filter((s) => s.end - s.start >= Math.min(MIN_SCENE_SECONDS, Math.max(0, end - start)))
    .sort((a, b) => a.start - b.start);
  if (scenes.length === 0) return buildScenes(start, end, [], base);
  const first = scenes[0]; if (first) first.start = start;
  const last = scenes[scenes.length - 1]; if (last) last.end = end;
  for (let i = 0; i < scenes.length - 1; i++) { const current = scenes[i]; const next = scenes[i + 1]; if (current && next) current.end = next.start; }
  const merged = scenes.filter((s, i) => i === scenes.length - 1 || (scenes[i + 1]?.start ?? end) - s.start >= Math.min(MIN_SCENE_SECONDS, Math.max(0, end - start))); for (let i = 0; i < merged.length - 1; i++) { const current = merged[i]; const next = merged[i + 1]; if (current && next) current.end = next.start; } const mergedLast = merged[merged.length - 1]; if (mergedLast) mergedLast.end = end; return merged.filter((s) => s.end > s.start);
}
export function splitScene(scenes: SceneSegment[], id: string, at: number): SceneSegment[] {
  return scenes.flatMap((s) => s.id !== id || at <= s.start + MIN_SCENE_SECONDS || at >= s.end - MIN_SCENE_SECONDS ? [s] : [{ ...s, end: at }, { ...s, id: sceneId(at), start: at }]);
}
export const updateSceneAdjust = (scenes: SceneSegment[], id: string, patch: Partial<SceneAdjust>) => scenes.map((s) => s.id === id ? { ...s, ...normalizeSceneAdjust({ ...s, ...patch }) } : s);
export const applyAdjustToAllScenes = (scenes: SceneSegment[], adjust: SceneAdjust) => scenes.map((s) => ({ ...s, ...normalizeSceneAdjust(adjust) }));
export function copySceneAdjust(scenes: SceneSegment[], fromId: string, toId: string): SceneSegment[] {
  const from = scenes.find((s) => s.id === fromId);
  return from ? updateSceneAdjust(scenes, toId, from) : scenes;
}
export const sceneAtTime = (scenes: SceneSegment[], time: number) => scenes.find((s) => time >= s.start && time < s.end) ?? scenes[scenes.length - 1];
export function effectiveVideoAdjust(base: VideoAdjust, scene: SceneSegment | undefined): VideoAdjust {
  return scene ? { ...base, zoom: scene.zoom, offsetX: scene.offsetX, offsetY: scene.offsetY } : base;
}
export function imageFilterCss(adjust: Pick<VideoAdjust, "brightness" | "contrast" | "saturation" | "effect">): string {
  const b = clamp(finite(adjust.brightness, 100), 50, 150);
  const c = clamp(finite(adjust.contrast, 100), 50, 150);
  const s = clamp(finite(adjust.saturation, 100), 0, 200);
  return [b !== 100 ? "brightness(" + b + "%)" : "", c !== 100 ? "contrast(" + c + "%)" : "", s !== 100 ? "saturate(" + s + "%)" : "", effectFilterCss(adjust.effect)].filter(Boolean).join(" ");
}
export const clampSpeed = (speed: number | undefined) => clamp(finite(speed, 1), 0.5, 2);
export function frameDifference(previous: Uint8ClampedArray, current: Uint8ClampedArray): number {
  const length = Math.min(previous.length, current.length);
  if (length === 0) return 0;
  let total = 0;
  for (let i = 0; i < length; i += 4) total += Math.abs((previous[i] ?? 0) - (current[i] ?? 0)) + Math.abs((previous[i + 1] ?? 0) - (current[i + 1] ?? 0)) + Math.abs((previous[i + 2] ?? 0) - (current[i + 2] ?? 0));
  return total / ((length / 4) * 3 * 255);
}
