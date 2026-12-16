import type { ImageEffect } from "./clips";
export const IMAGE_EFFECTS: { value: ImageEffect; label: string }[] = [
  { value: "none", label: "Sem efeito" },
  { value: "pb", label: "Preto e branco" },
  { value: "sombrio", label: "Sombrio" },
  { value: "filme-antigo", label: "Filme antigo" },
  { value: "vinheta", label: "Vinheta" },
  { value: "grao", label: "Grão" },
  { value: "glitch", label: "Glitch" },
  { value: "zoom-impacto", label: "Zoom impacto" },
];
export function isImageEffect(v: unknown): v is ImageEffect {
  return IMAGE_EFFECTS.some((e) => e.value === v);
}
export function effectFilterCss(effect: ImageEffect | undefined): string {
  switch (effect) {
    case "pb": return "grayscale(1) contrast(1.08)";
    case "sombrio": return "brightness(0.72) contrast(1.25) saturate(0.55)";
    case "filme-antigo": return "sepia(0.55) contrast(0.92) brightness(1.05) saturate(0.8)";
    case "vinheta": return "brightness(0.96) contrast(1.06)";
    case "grao": return "contrast(1.05) saturate(0.9)";
    case "glitch": return "contrast(1.2) saturate(1.6) hue-rotate(-12deg)";
    case "zoom-impacto": return "contrast(1.12) saturate(1.25)";
    default: return "";
  }
}
export function effectOverlayCss(effect: ImageEffect | undefined): string {
  switch (effect) {
    case "vinheta": return "radial-gradient(ellipse at center, transparent 52%, rgba(0,0,0,0.62) 100%)";
    case "grao": return "repeating-conic-gradient(rgba(255,255,255,0.16) 0% 0.4%, rgba(0,0,0,0.16) 0.4% 0.8%)";
    case "glitch": return "repeating-linear-gradient(0deg, rgba(255,0,80,0.14) 0 3px, transparent 3px 9px, rgba(0,229,255,0.14) 9px 12px, transparent 12px 22px)";
    case "filme-antigo": return "radial-gradient(ellipse at center, transparent 58%, rgba(59,36,8,0.45) 100%)";
    default: return "none";
  }
}
export function drawEffectOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, effect: ImageEffect | undefined, t: number) {
  if (!effect || effect === "none") return;
  ctx.save();
  if (effect === "vinheta" || effect === "filme-antigo") {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.72);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, effect === "vinheta" ? "rgba(0,0,0,0.62)" : "rgba(59,36,8,0.45)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  } else if (effect === "grao") {
    ctx.globalAlpha = 0.16;
    for (let i = 0; i < 900; i++) {
      const x = ((i * 7919 + Math.floor(t * 24) * 104729) % 1000) / 1000 * w;
      const y = ((i * 6271 + Math.floor(t * 24) * 31337) % 1000) / 1000 * h;
      ctx.fillStyle = i % 2 ? "#ffffff" : "#000000";
      ctx.fillRect(x, y, 2, 2);
    }
  } else if (effect === "glitch") {
    ctx.globalAlpha = 0.5;
    for (let y = 0; y < h; y += 22) {
      ctx.fillStyle = "rgba(255,0,80,0.14)"; ctx.fillRect(0, y, w, 3);
      ctx.fillStyle = "rgba(0,229,255,0.14)"; ctx.fillRect(0, y + 9, w, 3);
    }
  }
  ctx.restore();
}

/** Toque repetido no efeito ativo desliga (volta para "none"); outro efeito troca direto. */
export function toggleImageEffect(current: ImageEffect, next: ImageEffect): ImageEffect {
  return next !== "none" && current === next ? "none" : next;
}
