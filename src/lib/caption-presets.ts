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
