import type { ClipBrollOverlay } from "./clips";

/** Limites e formatos do B-roll, iguais para arquivo local e banco de mídia. */
export const BROLL_MAX_OVERLAYS = 3;
export const BROLL_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const BROLL_MAX_TOTAL_BYTES = 300 * 1024 * 1024;
export const BROLL_FILE_TYPES = [
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export function isBrollImageFile(file: { type: string }): boolean {
  return file.type.toLowerCase().startsWith("image/");
}

export function getActiveBrollOverlayIds(overlays: ClipBrollOverlay[], sourceTime: number): string[] {
  if (!Number.isFinite(sourceTime)) return [];
  return overlays
    .filter((overlay) => overlay.start <= sourceTime && sourceTime < overlay.end)
    .sort((a, b) => a.start - b.start)
    .map((overlay) => overlay.id);
}

export function getActiveBrollOverlayId(overlays: ClipBrollOverlay[], sourceTime: number): string | null {
  return getActiveBrollOverlayIds(overlays, sourceTime).at(-1) ?? null;
}

export function getBrollOpacity(overlay: ClipBrollOverlay, sourceTime: number): number {
  const duration = overlay.end - overlay.start;
  if (!Number.isFinite(sourceTime) || duration <= 0 || sourceTime < overlay.start || sourceTime >= overlay.end) return 0;
  const fadeIn = Math.min(overlay.transitionIn, duration / 2);
  const fadeOut = Math.min(overlay.transitionOut, duration / 2);
  const fadeInOpacity = fadeIn > 0 ? Math.min(1, Math.max(0, (sourceTime - overlay.start) / fadeIn)) : 1;
  const fadeOutOpacity = fadeOut > 0 ? Math.min(1, Math.max(0, (overlay.end - sourceTime) / fadeOut)) : 1;
  return Math.min(fadeInOpacity, fadeOutOpacity);
}

export function validateBrollOverlays(overlays: ClipBrollOverlay[], clipStart: number, clipEnd: number): void {
  if (!Array.isArray(overlays) || overlays.length > BROLL_MAX_OVERLAYS) throw new RangeError("Cada corte pode ter até 3 inserções de B-roll.");
  const ids = new Set<string>();
  let totalBytes = 0;
  for (const overlay of overlays) {
    if (!overlay || typeof overlay !== "object" || typeof overlay.id !== "string" || !overlay.id.trim() || ids.has(overlay.id) ||
        typeof overlay.name !== "string" || !overlay.name.trim() || overlay.name.length > 255 ||
        !(overlay.file instanceof Blob) || overlay.file.size <= 0 || overlay.file.size > BROLL_MAX_FILE_BYTES ||
        !(BROLL_FILE_TYPES as readonly string[]).includes(overlay.file.type.toLowerCase()) ||
        !Number.isFinite(overlay.start) || !Number.isFinite(overlay.end) || overlay.start < clipStart || overlay.end > clipEnd || overlay.end <= overlay.start ||
        !Number.isFinite(overlay.sourceOffset) || overlay.sourceOffset < 0 || overlay.sourceOffset > 60 ||
        (overlay.layout !== "pip" && overlay.layout !== "full") || !Number.isFinite(overlay.scale) || overlay.scale < 20 || overlay.scale > 60 ||
        !Number.isFinite(overlay.transitionIn) || overlay.transitionIn < 0 || overlay.transitionIn > 2 ||
        !Number.isFinite(overlay.transitionOut) || overlay.transitionOut < 0 || overlay.transitionOut > 2) {
      throw new TypeError("Inserção de B-roll inválida.");
    }
    ids.add(overlay.id);
    totalBytes += overlay.file.size;
    if (totalBytes > BROLL_MAX_TOTAL_BYTES) throw new RangeError("As inserções de B-roll excedem 300 MB por corte.");
  }
}

export function validateBrollSourceDuration(overlay: ClipBrollOverlay, sourceDuration: number): void {
  // Foto não tem duração própria: vale o intervalo configurado no corte.
  if (isBrollImageFile(overlay.file)) return;
  if (!Number.isFinite(sourceDuration) || sourceDuration <= 0 ||
      overlay.sourceOffset + (overlay.end - overlay.start) > sourceDuration + 0.001) {
    throw new RangeError(`O arquivo de B-roll ${overlay.name} é curto demais para o intervalo configurado.`);
  }
}
