import type { ClipBrollOverlay } from "./clips";

export function getActiveBrollOverlayId(overlays: ClipBrollOverlay[], sourceTime: number): string | null {
  if (!Number.isFinite(sourceTime)) return null;
  let active: ClipBrollOverlay | undefined;
  for (const overlay of overlays) {
    if (overlay.start <= sourceTime && sourceTime < overlay.end && (!active || overlay.start >= active.start)) active = overlay;
  }
  return active?.id ?? null;
}

export function validateBrollOverlays(overlays: ClipBrollOverlay[], clipStart: number, clipEnd: number): void {
  if (!Array.isArray(overlays) || overlays.length > 3) throw new RangeError("Cada corte pode ter até 3 inserções de B-roll.");
  const ids = new Set<string>();
  let totalBytes = 0;
  for (const overlay of overlays) {
    if (!overlay || typeof overlay !== "object" || typeof overlay.id !== "string" || !overlay.id.trim() || ids.has(overlay.id) ||
        typeof overlay.name !== "string" || !overlay.name.trim() || overlay.name.length > 255 ||
        !(overlay.file instanceof Blob) || overlay.file.size <= 0 || overlay.file.size > 100 * 1024 * 1024 ||
        !["video/mp4", "video/webm", "video/quicktime"].includes(overlay.file.type.toLowerCase()) ||
        !Number.isFinite(overlay.start) || !Number.isFinite(overlay.end) || overlay.start < clipStart || overlay.end > clipEnd || overlay.end <= overlay.start ||
        !Number.isFinite(overlay.sourceOffset) || overlay.sourceOffset < 0 || overlay.sourceOffset > 60 ||
        (overlay.layout !== "pip" && overlay.layout !== "full") || !Number.isFinite(overlay.scale) || overlay.scale < 20 || overlay.scale > 60) {
      throw new TypeError("Inserção de B-roll inválida.");
    }
    ids.add(overlay.id);
    totalBytes += overlay.file.size;
    if (totalBytes > 300 * 1024 * 1024) throw new RangeError("As inserções de B-roll excedem 300 MB por corte.");
  }
}
