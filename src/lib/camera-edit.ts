import type { ClipCameraSwitch } from "./clips";

export function getActiveCameraAngleId(switches: ClipCameraSwitch[], sourceTime: number): string | null {
  if (!Number.isFinite(sourceTime)) return null;
  let active: ClipCameraSwitch | undefined;
  for (const item of switches) {
    if (item.at <= sourceTime && (!active || item.at >= active.at)) active = item;
  }
  return active?.angleId ?? null;
}
