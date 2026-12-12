import type { CSSProperties } from "react";

import type { CaptionStyle } from "./clips";

/** Identificadores dos presets do novo modelo de legenda. */
export type CaptionPresetId =
  | "classica"
  | "amarela"
  | "caixa-preta"
  | "pilula"
  | "neon"
  | "impacto"
  | "viral"
  | "pilula-rosa"
  | "quadrinho"
  | "elegante"
  | "fina";

/** Identificadores do modelo antigo de legenda, mantidos como apelidos. */
export type LegacyCaptionPresetId = "creator" | "classic" | "minimal";

/** Formas de desenho de um preset (o canvas usa este campo no Passo 8). */
export type CaptionPresetDrawType = "outline" | "box" | "pill" | "neon";

/** Espessura do contorno dos presets do tipo "outline". */
export type CaptionPresetOutlineWeight = "thick" | "thin" | "light";

export type CaptionPreset = {
  id: CaptionPresetId;
  label: string;
  fontFamily: string;
  fontWeight: number;
  color: string;
  highlightColor: string;
  drawType: CaptionPresetDrawType;
  backgroundColor?: string;
  baseSize: number;
  uppercase: boolean;
  outlineWeight?: CaptionPresetOutlineWeight;
};

export const CAPTION_PRESETS: Record<CaptionPresetId, CaptionPreset> = {
  classica: {
    id: "classica",
    label: "Clássica",
    fontFamily: "Montserrat",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#FFE600",
    drawType: "outline",
    baseSize: 84,
    uppercase: true,
  },
  amarela: {
    id: "amarela",
    label: "Amarela",
    fontFamily: "Montserrat",
    fontWeight: 800,
    color: "#FFFF00",
    highlightColor: "#FFFFFF",
    drawType: "outline",
    baseSize: 84,
    uppercase: true,
  },
  "caixa-preta": {
    id: "caixa-preta",
    label: "Caixa Preta",
    fontFamily: "Montserrat",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#FFE600",
    drawType: "box",
    backgroundColor: "#000000",
    baseSize: 74,
    uppercase: true,
  },
  pilula: {
    id: "pilula",
    label: "Pílula",
    fontFamily: "Archivo Black",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#FFE600",
    drawType: "pill",
    backgroundColor: "#000000",
    baseSize: 78,
    uppercase: true,
  },
  neon: {
    id: "neon",
    label: "Neon",
    fontFamily: "Oswald",
    fontWeight: 700,
    color: "#FFFFFF",
    highlightColor: "#39FF8A",
    drawType: "neon",
    baseSize: 90,
    uppercase: true,
  },
  impacto: {
    id: "impacto",
    label: "Impacto",
    fontFamily: "Anton",
    fontWeight: 400,
    color: "#FFE600",
    highlightColor: "#FFFFFF",
    drawType: "outline",
    baseSize: 96,
    uppercase: true,
    outlineWeight: "thick",
  },
  viral: {
    id: "viral",
    label: "Viral",
    fontFamily: "Montserrat",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#00E676",
    drawType: "outline",
    baseSize: 88,
    uppercase: true,
  },
  "pilula-rosa": {
    id: "pilula-rosa",
    label: "Pílula Rosa",
    fontFamily: "Archivo Black",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#FF3D81",
    drawType: "pill",
    backgroundColor: "#FF3D81",
    baseSize: 78,
    uppercase: true,
  },
  quadrinho: {
    id: "quadrinho",
    label: "Quadrinho",
    fontFamily: "Bangers",
    fontWeight: 400,
    color: "#FFFFFF",
    highlightColor: "#FFE600",
    drawType: "outline",
    baseSize: 92,
    uppercase: false,
  },
  elegante: {
    id: "elegante",
    label: "Elegante",
    fontFamily: "Playfair Display",
    fontWeight: 700,
    color: "#FFFFFF",
    highlightColor: "#FFD27A",
    drawType: "outline",
    baseSize: 76,
    uppercase: false,
    outlineWeight: "thin",
  },
  fina: {
    id: "fina",
    label: "Fina",
    fontFamily: "Poppins",
    fontWeight: 800,
    color: "#FFFFFF",
    highlightColor: "#FFE600",
    drawType: "outline",
    baseSize: 76,
    uppercase: false,
    outlineWeight: "light",
  },
};

export const CAPTION_PRESET_IDS: readonly CaptionPresetId[] = [
  "classica",
  "amarela",
  "caixa-preta",
  "pilula",
  "neon",
  "impacto",
  "viral",
  "pilula-rosa",
  "quadrinho",
  "elegante",
  "fina",
];

/** Apelidos do modelo antigo para os presets novos. */
export const LEGACY_CAPTION_PRESET_ALIASES: Record<LegacyCaptionPresetId, CaptionPresetId> = {
  creator: "caixa-preta",
  classic: "classica",
  minimal: "fina",
};

/** Fontes do modelo antigo e a fonte do Google correspondente. */
export const LEGACY_CAPTION_FONT_FAMILIES: Record<string, string> = {
  system: "Inter",
  sans: "Inter",
  serif: "Playfair Display",
};

export function isCaptionPresetId(value: string): value is CaptionPresetId {
  return value in CAPTION_PRESETS;
}

export function isLegacyCaptionPresetId(value: string): value is LegacyCaptionPresetId {
  return value in LEGACY_CAPTION_PRESET_ALIASES;
}

/** Resolve um id de preset (novo ou apelido antigo) para o id novo. */
export function resolveCaptionPresetId(value: string): CaptionPresetId {
  if (isLegacyCaptionPresetId(value)) return LEGACY_CAPTION_PRESET_ALIASES[value];
  if (isCaptionPresetId(value)) return value;
  return "classica";
}

/** Devolve o apelido antigo de um preset, quando existe, para a aba de legendas atual. */
export function legacyCaptionPresetId(presetId: CaptionPresetId): string {
  for (const [legacyId, newId] of Object.entries(LEGACY_CAPTION_PRESET_ALIASES)) {
    if (newId === presetId) return legacyId;
  }
  return presetId;
}

/** Resolve uma fonte do modelo antigo ("system" | "sans" | "serif") para a fonte do Google. */
export function resolveCaptionFontFamily(value: string): string {
  return LEGACY_CAPTION_FONT_FAMILIES[value] ?? value;
}

/** Devolve o valor antigo da fonte, quando existe, para a aba de legendas atual. */
export function legacyCaptionFontFamily(fontFamily: string): string {
  for (const [legacyFamily, newFamily] of Object.entries(LEGACY_CAPTION_FONT_FAMILIES)) {
    if (newFamily === fontFamily) return legacyFamily;
  }
  return fontFamily;
}

/** Devolve o preset da tabela, com retorno seguro para "classica" quando o id é desconhecido. */
export function captionPresetStyle(presetId: string): CaptionPreset {
  return CAPTION_PRESETS[resolveCaptionPresetId(presetId)] ?? CAPTION_PRESETS.classica;
}

/** Propriedades CSS da prévia em DOM a partir de um CaptionStyle (o Passo 7 liga na aba de legendas). */
export function captionCssForPreset(style: CaptionStyle): CSSProperties {
  const preset = captionPresetStyle(style.preset);
  const fontFamily = style.fontFamily || preset.fontFamily;
  const css: CSSProperties = {
    fontFamily: `"${fontFamily}", sans-serif`,
    fontWeight: preset.fontWeight,
    color: style.color,
    textTransform: preset.uppercase ? "uppercase" : "none",
  };
  if (preset.drawType === "box" || preset.drawType === "pill") {
    css.backgroundColor = preset.backgroundColor ?? style.backgroundColor;
    css.borderRadius = preset.drawType === "pill" ? "999px" : "12px";
    css.padding = "0.1em 0.35em";
  }
  if (preset.drawType === "outline") {
    if (preset.outlineWeight === "thick") {
      css.textShadow = "0 4px 0 #000, 3px 3px 0 #000, -3px -3px 0 #000, 0 0 14px rgba(0, 0, 0, 0.65)";
    } else if (preset.outlineWeight === "thin") {
      css.textShadow = "0 1px 0 #000, 1px 1px 0 #000, -1px -1px 0 #000, 0 0 8px rgba(0, 0, 0, 0.65)";
    } else if (preset.outlineWeight === "light") {
      css.textShadow = "0 2px 12px rgba(0, 0, 0, 0.65)";
    } else {
      css.textShadow = "0 3px 0 #000, 2px 2px 0 #000, -2px -2px 0 #000, 0 0 12px rgba(0, 0, 0, 0.65)";
    }
  }
  if (preset.drawType === "neon") {
    css.textShadow = `0 0 8px ${preset.highlightColor}, 0 0 24px ${preset.highlightColor}, 0 0 48px ${preset.highlightColor}`;
  }
  return css;
}

export type DrawCaptionLineOptions = {
  /** Tamanho da fonte já aplicado em `ctx.font` (Passo 7), em px do canvas. */
  fontSize?: number;
  /** Índice da palavra destacada dentro da linha (karaoke); `null` desenha a linha sem destaque. */
  highlightWordIndex?: number | null;
};

/**
 * Desenha UMA linha de legenda no canvas conforme o `drawType` do preset.
 * Usa a fonte já definida em `ctx` (Passo 7) e nunca a redefine; centraliza
 * o texto horizontalmente em `x`. A caixa alta (`uppercase`) é aplicada antes
 * de medir o texto, para a largura medida ser a desenhada.
 */
export function drawCaptionLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  style: CaptionStyle,
  opts: DrawCaptionLineOptions = {},
): void {
  const preset = captionPresetStyle(style.preset);
  const displayText = style.uppercase ? text.toUpperCase() : text;
  if (!displayText) return;
  const fontSize = opts.fontSize ?? style.fontSize;
  const textColor = style.color;
  const highlightColor = style.highlightColor ?? preset.highlightColor;
  const background = preset.backgroundColor ?? style.backgroundColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";

  const outlineWidth =
    preset.outlineWeight === "thick"
      ? fontSize * 0.18
      : preset.outlineWeight === "light"
        ? fontSize * 0.07
        : preset.outlineWeight === "thin"
          ? fontSize * 0.1
          : fontSize * 0.14;
  const outlineColor =
    preset.outlineWeight === "light"
      ? "rgba(0, 0, 0, 0.75)"
      : "rgba(0, 0, 0, 0.92)";
  const padX = fontSize * 0.26;
  const padY = fontSize * 0.14;
  const boxHeight = fontSize * 1.16 + padY * 2;

  const drawBackground = (lineWidth: number) => {
    const boxWidth = lineWidth + padX * 2;
    const radius =
      preset.drawType === "pill" ? boxHeight / 2 : fontSize * 0.19;
    ctx.fillStyle = `${background}d1`;
    ctx.beginPath();
    ctx.roundRect(
      x - boxWidth / 2,
      y - fontSize * 0.58 - padY,
      boxWidth,
      boxHeight,
      radius,
    );
    ctx.fill();
  };

  const drawWord = (word: string, wordX: number, highlighted: boolean) => {
    const fill = highlighted ? highlightColor : textColor;
    if (preset.drawType === "outline") {
      ctx.lineWidth = outlineWidth;
      ctx.strokeStyle = outlineColor;
      ctx.strokeText(word, wordX, y);
      ctx.fillStyle = fill;
      ctx.fillText(word, wordX, y);
      return;
    }
    if (preset.drawType === "neon") {
      ctx.shadowColor = preset.highlightColor;
      ctx.shadowBlur = fontSize * 0.25;
      ctx.fillStyle = fill;
      ctx.fillText(word, wordX, y);
      ctx.shadowColor = "transparent";
      ctx.shadowBlur = 0;
      return;
    }
    ctx.fillStyle = fill;
    ctx.fillText(word, wordX, y);
  };

  const highlightIndex = opts.highlightWordIndex;
  if (typeof highlightIndex === "number" && highlightIndex >= 0) {
    const words = displayText.split(" ").filter(Boolean);
    if (words.length === 0) return;
    const spaceWidth = ctx.measureText(" ").width;
    const widths = words.map((word) => ctx.measureText(word).width);
    const wordsWidth = widths.reduce((sum, width) => sum + width, 0);
    const totalWidth =
      wordsWidth + spaceWidth * Math.max(0, words.length - 1);
    if (preset.drawType === "box" || preset.drawType === "pill") {
      drawBackground(totalWidth);
    }
    const activeIndex = highlightIndex < words.length ? highlightIndex : -1;
    ctx.textAlign = "left";
    let cursorX = x - totalWidth / 2;
    words.forEach((word, index) => {
      drawWord(word, cursorX, index === activeIndex);
      cursorX += (widths[index] ?? 0) + spaceWidth;
    });
    ctx.textAlign = "center";
    return;
  }

  if (preset.drawType === "box" || preset.drawType === "pill") {
    drawBackground(ctx.measureText(displayText).width);
  }
  drawWord(displayText, x, false);
}
