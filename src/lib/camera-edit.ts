import type { ClipCameraAngle, ClipCameraSwitch } from "./clips";

export function getActiveCameraAngleId(switches: ClipCameraSwitch[], sourceTime: number): string | null {
  if (!Number.isFinite(sourceTime)) return null;
  let active: ClipCameraSwitch | undefined;
  for (const item of switches) {
    if (item.at <= sourceTime && (!active || item.at >= active.at)) active = item;
  }
  return active?.angleId ?? null;
}

export function validateCameraAngleSources(angles: ClipCameraAngle[]): void {
  if (!Array.isArray(angles) || angles.length > 3) throw new RangeError("Cada corte pode ter até 3 câmeras adicionais.");
  const ids = new Set<string>();
  let totalBytes = 0;
  for (const angle of angles) {
    if (!angle || typeof angle !== "object" || typeof angle.id !== "string" || !angle.id.trim() || angle.id.length > 128 ||
        ids.has(angle.id) || typeof angle.name !== "string" || !angle.name.trim() || angle.name.length > 255 ||
        !(angle.file instanceof Blob) || angle.file.size <= 0 || angle.file.size > 300 * 1024 * 1024 ||
        !["video/mp4", "video/webm", "video/quicktime"].includes(angle.file.type.toLowerCase()) ||
        !Number.isFinite(angle.syncOffset) || angle.syncOffset < -60 || angle.syncOffset > 60) {
      throw new TypeError("Ângulo de câmera adicional inválido.");
    }
    ids.add(angle.id);
    totalBytes += angle.file.size;
    if (totalBytes > 600 * 1024 * 1024) throw new RangeError("Os ângulos adicionais excedem 600 MB por projeto.");
  }
}

export type CameraTransitionState = { fromId: string | null; toId: string; progress: number };

export function getCameraTransitionState(switches: ClipCameraSwitch[], sourceTime: number): CameraTransitionState | null {
  if (!Number.isFinite(sourceTime)) return null;
  const ordered = [...switches].sort((a, b) => (a?.at ?? Number.NEGATIVE_INFINITY) - (b?.at ?? Number.NEGATIVE_INFINITY));
  let activeIndex = -1;
  for (let index = 0; index < ordered.length; index++) {
    const item = ordered[index];
    if (item && item.at <= sourceTime) activeIndex = index;
    else break;
  }
  if (activeIndex < 0) return null;
  const active = ordered[activeIndex];
  if (!active) return null;
  const duration = active.transitionDuration ?? 0;
  if (duration <= 0 || sourceTime >= active.at + duration) return null;
  const previous = activeIndex > 0 ? ordered[activeIndex - 1]?.angleId ?? null : null;
  return { fromId: previous, toId: active.angleId, progress: Math.max(0, Math.min(1, (sourceTime - active.at) / duration)) };
}

export function validateCameraSwitches(switches: ClipCameraSwitch[], angles: ClipCameraAngle[], minTime = 0, maxTime = Number.POSITIVE_INFINITY): void {
  if (!Array.isArray(switches) || switches.length > 20) throw new RangeError("Cada corte pode ter até 20 trocas de câmera.");
  if (!Number.isFinite(minTime) || minTime < 0 || (maxTime !== Number.POSITIVE_INFINITY && (!Number.isFinite(maxTime) || maxTime < minTime))) {
    throw new TypeError("Intervalo de trocas de câmera inválido.");
  }
  const ids = new Set(angles.map((angle) => angle.id));
  const ordered = [...switches].sort((a, b) => (a?.at ?? Number.NEGATIVE_INFINITY) - (b?.at ?? Number.NEGATIVE_INFINITY));
  let previousEnd = Number.NEGATIVE_INFINITY;
  let previousAt = Number.NEGATIVE_INFINITY;
  for (const item of ordered) {
    const duration = item?.transitionDuration ?? 0;
    if (!item || typeof item !== "object" || !Number.isFinite(item.at) || item.at < minTime || item.at > maxTime ||
        item.at <= previousAt || typeof item.angleId !== "string" || !ids.has(item.angleId) ||
        !Number.isFinite(duration) || duration < 0 || duration > 2 || item.at + duration > maxTime) {
      throw new TypeError("Troca de câmera inválida.");
    }
    if (item.at < previousEnd) throw new TypeError("As dissoluções de câmera não podem se sobrepor.");
    previousAt = item.at;
    previousEnd = item.at + duration;
  }
}
