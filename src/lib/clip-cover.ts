/** Capa do corte (Premium): lógica pura + desenho em canvas, tudo no navegador. */

export const COVER_WIDTH = 1080;
export const COVER_HEIGHT = 1920;

/** Zona segura: longe dos botões da direita, do topo e da legenda inferior das plataformas. */
export const COVER_SAFE_ZONE = { x: 64, y: 190, width: 832, height: 1240 } as const;

export type CoverTemplate = "baixo" | "topo" | "faixa";
export type CoverAccent = "gradiente" | "violeta" | "ciano" | "magenta";

export const COVER_TEMPLATES: { id: CoverTemplate; label: string }[] = [
  { id: "baixo", label: "Gancho grande embaixo" },
  { id: "topo", label: "Gancho no topo" },
  { id: "faixa", label: "Faixa gradiente" },
];

export const COVER_ACCENTS: { id: CoverAccent; label: string; from: string; to: string }[] = [
  { id: "gradiente", label: "Violeta → ciano", from: "#7C3AED", to: "#22D3EE" },
  { id: "violeta", label: "Violeta", from: "#A78BFA", to: "#A78BFA" },
  { id: "ciano", label: "Ciano", from: "#22D3EE", to: "#22D3EE" },
  { id: "magenta", label: "Magenta", from: "#E879F9", to: "#E879F9" },
];

export type CoverOptions = {
  text: string;
  template: CoverTemplate;
  accent: CoverAccent;
  darken: boolean;
};

export function defaultCoverText(hook?: string | null, title?: string | null): string {
  return (hook?.trim() || title?.trim() || "Assista até o fim").slice(0, 90);
}

/** Quebra o texto em linhas curtas; palavra longa é partida e o excesso vira reticências. */
export function wrapCoverText(text: string, maxChars = 14, maxLines = 4): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const lines: string[] = [];
  let line = "";
  const push = () => {
    if (line) lines.push(line);
    line = "";
  };
  for (const raw of words) {
    let word = raw;
    while (word.length > maxChars) {
      if (line) push();
      lines.push(word.slice(0, maxChars));
      word = word.slice(maxChars);
    }
    if (!word) continue;
    if (!line) line = word;
    else if (`${line} ${word}`.length <= maxChars) line = `${line} ${word}`;
    else {
      push();
      line = word;
    }
  }
  push();
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  kept[maxLines - 1] = `${(kept[maxLines - 1] ?? "").replace(/[….]$/, "")}…`;
  return kept;
}

export type CoverGeometry = {
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  bandY: number | null;
  bandHeight: number;
};

/** Geometria do texto por modelo, sempre dentro da zona segura. */
export function coverGeometry(template: CoverTemplate, lineCount: number): CoverGeometry {
  const lines = Math.max(1, Math.min(4, lineCount));
  const fontSize = template === "faixa" ? 78 : 96;
  const lineHeight = Math.round(fontSize * 1.08);
  const height = lines * lineHeight;
  const safe = COVER_SAFE_ZONE;
  if (template === "topo") {
    return { x: safe.x, y: safe.y, width: safe.width, height, fontSize, lineHeight, bandY: null, bandHeight: 0 };
  }
  if (template === "faixa") {
    const bandHeight = height + 96;
    const bandY = 1010;
    return { x: safe.x, y: bandY + 48, width: safe.width, height, fontSize, lineHeight, bandY, bandHeight };
  }
  return {
    x: safe.x,
    y: safe.y + safe.height - height,
    width: safe.width,
    height,
    fontSize,
    lineHeight,
    bandY: null,
    bandHeight: 0,
  };
}

/** Tempos candidatos espalhados pelo corte, sem repetir nem sair do intervalo. */
export function candidateFrameTimes(start: number, end: number, count = 4): number[] {
  const from = Math.max(0, Number.isFinite(start) ? start : 0);
  const to = Number.isFinite(end) ? end : from;
  if (to <= from) return [Math.round(from * 100) / 100];
  const fractions = [0.12, 0.38, 0.62, 0.88, 0.25, 0.5, 0.75];
  const times: number[] = [];
  for (const fraction of fractions.slice(0, Math.max(1, count))) {
    const time = Math.round((from + (to - from) * fraction) * 100) / 100;
    if (!times.some((item) => Math.abs(item - time) < 0.05)) times.push(time);
  }
  return times;
}

export function coverFileName(title: string, extension: "png" | "jpg"): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
  return `${slug || "corte"}-capa.${extension}`;
}

/** Retângulo de origem para preencher 9:16 sem deformar o quadro. */
export function coverCropRect(sourceWidth: number, sourceHeight: number) {
  const targetRatio = COVER_WIDTH / COVER_HEIGHT;
  const sourceRatio = sourceWidth / Math.max(1, sourceHeight);
  if (sourceRatio > targetRatio) {
    const width = Math.round(sourceHeight * targetRatio);
    return { sx: Math.round((sourceWidth - width) / 2), sy: 0, sw: width, sh: sourceHeight };
  }
  const height = Math.round(sourceWidth / targetRatio);
  return { sx: 0, sy: Math.round((sourceHeight - height) / 2), sw: sourceWidth, sh: height };
}

export type SavedClipCover = CoverOptions & {
  frameTime: number | null;
  imageDataUrl: string;
  savedAt: string;
};

const storageKey = (clipId: string) => `corta:clip-cover:${clipId}`;

type CoverStorage = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): CoverStorage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** Capa salva junto do projeto local (mesmo navegador), para reabrir depois. */
export function loadSavedCover(clipId: string, storage = browserStorage()): SavedClipCover | null {
  if (!clipId || !storage) return null;
  try {
    const raw = storage.getItem(storageKey(clipId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedClipCover>;
    if (typeof parsed.imageDataUrl !== "string" || !parsed.imageDataUrl.startsWith("data:image/")) return null;
    return {
      text: typeof parsed.text === "string" ? parsed.text : "",
      template: COVER_TEMPLATES.some((item) => item.id === parsed.template) ? (parsed.template as CoverTemplate) : "baixo",
      accent: COVER_ACCENTS.some((item) => item.id === parsed.accent) ? (parsed.accent as CoverAccent) : "gradiente",
      darken: parsed.darken !== false,
      frameTime: typeof parsed.frameTime === "number" ? parsed.frameTime : null,
      imageDataUrl: parsed.imageDataUrl,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

export function saveSavedCover(clipId: string, cover: SavedClipCover, storage = browserStorage()): boolean {
  if (!clipId || !storage) return false;
  try {
    storage.setItem(storageKey(clipId), JSON.stringify(cover));
    return true;
  } catch {
    return false;
  }
}

/** Desenha a capa 1080×1920 no canvas: quadro, escurecimento opcional e gancho da marca. */
export function drawClipCover(
  canvas: HTMLCanvasElement,
  image: (CanvasImageSource & { width: number; height: number }) | null,
  options: CoverOptions,
): void {
  canvas.width = COVER_WIDTH;
  canvas.height = COVER_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.fillStyle = "#0A0822";
  ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
  if (image && image.width > 0 && image.height > 0) {
    const crop = coverCropRect(image.width, image.height);
    ctx.drawImage(image, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, COVER_WIDTH, COVER_HEIGHT);
  }
  const accent = COVER_ACCENTS.find((item) => item.id === options.accent) ?? { id: "gradiente" as const, label: "Violeta → ciano", from: "#7C3AED", to: "#22D3EE" };
  if (options.darken) {
    const shade = ctx.createLinearGradient(0, 0, 0, COVER_HEIGHT);
    shade.addColorStop(0, "rgba(10,8,34,0.55)");
    shade.addColorStop(0.45, "rgba(10,8,34,0.12)");
    shade.addColorStop(1, "rgba(10,8,34,0.82)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, COVER_WIDTH, COVER_HEIGHT);
  }
  const lines = wrapCoverText(options.text.toUpperCase(), options.template === "faixa" ? 16 : 14);
  const geo = coverGeometry(options.template, Math.max(1, lines.length));
  if (geo.bandY !== null) {
    const band = ctx.createLinearGradient(0, geo.bandY, COVER_WIDTH, geo.bandY + geo.bandHeight);
    band.addColorStop(0, "rgba(124,58,237,0.92)");
    band.addColorStop(1, "rgba(34,211,238,0.92)");
    ctx.fillStyle = band;
    ctx.fillRect(0, geo.bandY, COVER_WIDTH, geo.bandHeight);
  }
  let fontSize = geo.fontSize;
  const setFont = () => {
    ctx.font = `800 ${fontSize}px Montserrat, "Bricolage Grotesque", sans-serif`;
  };
  setFont();
  while (fontSize > 44 && lines.some((line) => ctx.measureText(line).width > geo.width)) {
    fontSize -= 4;
    setFont();
  }
  const lineHeight = Math.round(fontSize * 1.08);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  ctx.shadowColor = "rgba(10,8,34,0.85)";
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  lines.forEach((line, index) => {
    const y = geo.y + index * lineHeight;
    ctx.strokeStyle = "rgba(10,8,34,0.92)";
    ctx.lineWidth = Math.max(6, fontSize / 9);
    ctx.strokeText(line, geo.x, y);
    if (accent.from === accent.to) {
      ctx.fillStyle = accent.from;
    } else {
      const gradient = ctx.createLinearGradient(geo.x, y, geo.x + geo.width, y);
      gradient.addColorStop(0, "#FFFFFF");
      gradient.addColorStop(0.45, accent.from);
      gradient.addColorStop(1, accent.to);
      ctx.fillStyle = gradient;
    }
    ctx.fillText(line, geo.x, y);
  });
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  const bar = ctx.createLinearGradient(geo.x, 0, geo.x + 220, 0);
  bar.addColorStop(0, "#7C3AED");
  bar.addColorStop(1, "#22D3EE");
  ctx.fillStyle = bar;
  const barY = options.template === "topo" ? geo.y + lines.length * lineHeight + 28 : geo.y - 42;
  ctx.fillRect(geo.x, Math.max(COVER_SAFE_ZONE.y - 42, barY), 220, 14);
}
