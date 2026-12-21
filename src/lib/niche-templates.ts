import {
  CAPTION_PRESET_IDS,
  captionPresetStyle,
  type CaptionPresetId,
} from "./caption-presets";
import { detectKeepRanges } from "./cleanup";
import {
  applyClipSettingsToAll,
  applyVideoMode,
  DEFAULT_CAPTION_STYLE,
  isVideoMode, normalizeVideoAdjust, type VideoAdjust,
  videoModeFromLegacy,
  type Clip,
  type TimedWord,
  type VideoMode,
} from "./clips";

/**
 * Modelos prontos por nicho (Premium, sem bloquear o uso).
 *
 * Um modelo é só uma combinação do que o editor já tem: preset de legenda,
 * modo de vídeo, gancho de texto, trecho gancho e remoção de silêncio.
 * Aplicar um modelo nunca apaga título, texto do gancho nem os tempos
 * (início/fim e trecho gancho) de cada corte.
 */
export type NicheTemplate = {
  id: string;
  name: string;
  /** O que o modelo faz, em português simples, para mostrar no cartão. */
  description: string;
  captionPreset: CaptionPresetId;
  videoMode: VideoMode;
  videoAdjust?: VideoAdjust | undefined;
  hookEnabled: boolean;
  hookSegmentEnabled: boolean;
  cleanupEnabled: boolean;
  /** Modelo salvo pela pessoa ("Salvar meu modelo"), não um dos prontos. */
  custom?: boolean;
};

export const NICHE_TEMPLATES: NicheTemplate[] = [
  {
    id: "podcast", videoAdjust: { zoom: 1, offsetX: 0, offsetY: 0, foregroundScale: 96, blurStrength: 36, backgroundDarken: 40, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Podcast",
    description:
      "Legenda clássica fácil de ler, vídeo desfocado nas bordas, gancho de texto ligado e silêncios removidos para a conversa não arrastar.",
    captionPreset: "classica",
    videoMode: "blurred",
    hookEnabled: true,
    hookSegmentEnabled: false,
    cleanupEnabled: true,
  },
  {
    id: "loja-vendas", videoAdjust: { zoom: 1.15, offsetX: 0, offsetY: 0, foregroundScale: 100, blurStrength: 32, backgroundDarken: 35, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Loja / Vendas",
    description:
      "Legenda viral chamativa, vídeo recortado no produto, gancho de texto e trecho gancho ligados e silêncios removidos para ir direto ao ponto.",
    captionPreset: "viral",
    videoMode: "cropped",
    hookEnabled: true,
    hookSegmentEnabled: true,
    cleanupEnabled: true,
  },
  {
    id: "igreja", videoAdjust: { zoom: 1, offsetX: 0, offsetY: 0, foregroundScale: 94, blurStrength: 40, backgroundDarken: 45, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Igreja",
    description:
      "Legenda elegante e discreta, vídeo desfocado nas bordas, gancho de texto ligado e pausas preservadas, sem remover silêncios da pregação.",
    captionPreset: "elegante",
    videoMode: "blurred",
    hookEnabled: true,
    hookSegmentEnabled: false,
    cleanupEnabled: false,
  },
  {
    id: "humor", videoAdjust: { zoom: 1.1, offsetX: 0, offsetY: 0, foregroundScale: 100, blurStrength: 28, backgroundDarken: 25, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Humor",
    description:
      "Legenda de quadrinhos bem colorida, vídeo recortado no rosto, gancho de texto e trecho gancho ligados e pausas preservadas para não estragar o tempo da piada.",
    captionPreset: "quadrinho",
    videoMode: "cropped",
    hookEnabled: true,
    hookSegmentEnabled: true,
    cleanupEnabled: false,
  },
  {
    id: "educacao", videoAdjust: { zoom: 1, offsetX: 0, offsetY: 0, foregroundScale: 98, blurStrength: 32, backgroundDarken: 35, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Educação",
    description:
      "Legenda em caixa preta fácil de acompanhar, vídeo no formato original, sem gancho chamativo e silêncios removidos para a aula ficar direta.",
    captionPreset: "caixa-preta",
    videoMode: "original",
    hookEnabled: false,
    hookSegmentEnabled: false,
    cleanupEnabled: true,
  },
  {
    id: "noticias", videoAdjust: { zoom: 1.05, offsetX: 0, offsetY: 0, foregroundScale: 100, blurStrength: 32, backgroundDarken: 35, brightness: 100, contrast: 100, saturation: 100, speed: 1 },
    name: "Notícias",
    description:
      "Legenda fina e limpa, vídeo no formato original, gancho de texto como manchete e silêncios removidos para a notícia ficar enxuta.",
    captionPreset: "fina",
    videoMode: "original",
    hookEnabled: true,
    hookSegmentEnabled: false,
    cleanupEnabled: true,
  },
];

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Valida um modelo vindo de fora (ex.: guardado no navegador). */
export function isNicheTemplate(value: unknown): value is NicheTemplate {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    value["id"].trim().length > 0 &&
    typeof value["name"] === "string" &&
    value["name"].trim().length > 0 &&
    typeof value["description"] === "string" &&
    typeof value["captionPreset"] === "string" &&
    (CAPTION_PRESET_IDS as readonly string[]).includes(value["captionPreset"]) &&
    isVideoMode(value["videoMode"]) &&
    (value["videoAdjust"] === undefined || isRecord(value["videoAdjust"])) &&
    typeof value["hookEnabled"] === "boolean" &&
    typeof value["hookSegmentEnabled"] === "boolean" &&
    typeof value["cleanupEnabled"] === "boolean" &&
    (value["custom"] === undefined || typeof value["custom"] === "boolean")
  );
}

/** Resumo em português simples do que o modelo muda, para a confirmação. */
export function describeNicheTemplate(template: NicheTemplate): string[] {
  const preset = captionPresetStyle(template.captionPreset);
  const video =
    template.videoMode === "blurred"
      ? "vídeo desfocado nas bordas"
      : template.videoMode === "cropped"
        ? "vídeo recortado"
        : "vídeo no formato original";
  return [
    `Legenda: ${preset.label}`,
    `Vídeo: ${video}`,
    `Gancho de texto: ${template.hookEnabled ? "ligado" : "desligado"}`,
    `Trecho gancho: ${template.hookSegmentEnabled ? "ligado" : "desligado"}`,
    `Remoção de silêncio: ${template.cleanupEnabled ? "ligada" : "desligada"}`,
  ];
}

/**
 * Aplica o modelo a um corte, preservando título, texto do gancho, tempos,
 * trecho gancho e todo o resto que o modelo não cobre.
 *
 * Ligar a remoção de silêncio precisa dos trechos de fala daquele corte:
 * eles são detectados das palavras (`words` ou os tempos já editados do
 * corte). Sem fala detectada, a limpeza fica desligada (como no editor,
 * onde ela não pode ser ativada sem fala) e o resto do modelo é aplicado.
 */
export function applyNicheTemplateToClip(
  clip: Clip,
  template: NicheTemplate,
  words?: TimedWord[],
): Clip {
  const preset = captionPresetStyle(template.captionPreset);
  const currentStyle = clip.captionStyle ?? DEFAULT_CAPTION_STYLE;
  const withVideoMode = applyVideoMode(clip, template.videoMode);

  let cleanup = clip.cleanup;
  if (template.cleanupEnabled) {
    const removeFillers = clip.cleanup?.removeFillers ?? true;
    const speechWords = clip.wordTimings ?? words ?? [];
    const keepRanges = detectKeepRanges(speechWords, clip.start, clip.end, {
      removeFillers,
    });
    cleanup =
      keepRanges.length > 0
        ? { enabled: true, removeFillers, keepRanges }
        : clip.cleanup
          ? { ...clip.cleanup, enabled: false }
          : undefined;
  } else if (clip.cleanup) {
    cleanup = { ...clip.cleanup, enabled: false };
  }

  return {
    ...withVideoMode,
    captionStyle: {
      ...currentStyle,
      preset: template.captionPreset,
      fontFamily: preset.fontFamily,
      color: preset.color,
      highlightColor: preset.highlightColor,
      backgroundColor: preset.backgroundColor ?? currentStyle.backgroundColor,
      uppercase: preset.uppercase,
    },
    hookEnabled: template.hookEnabled,
    hookSegmentEnabled: template.hookSegmentEnabled,
    cleanup,
  };
}

/**
 * Aplica o modelo a todos os cortes reaproveitando o "aplicar a todos"
 * (Passo 22): o modelo entra no corte atual e as configurações dele são
 * copiadas para os demais, que mantêm título, gancho e tempos próprios.
 * A remoção de silêncio é recalculada corte a corte, porque os trechos de
 * fala de um corte não servem para outro.
 */
export function applyNicheTemplateToAllClips(
  clips: Clip[],
  sourceId: string,
  template: NicheTemplate,
  words?: TimedWord[],
): Clip[] {
  const source = clips.find((clip) => clip.id === sourceId);
  if (!source) return clips;
  const withSource = clips.map((clip) =>
    clip.id === sourceId
      ? applyNicheTemplateToClip(clip, template, words)
      : clip,
  );
  const copied = applyClipSettingsToAll(withSource, sourceId);
  return copied.map((clip) =>
    clip.id === sourceId
      ? clip
      : applyNicheTemplateToClip(clip, template, words),
  );
}

/**
 * Monta um modelo personalizado a partir das configurações atuais do corte.
 * Devolve `null` se o nome estiver vazio.
 */
export function nicheTemplateFromClip(
  clip: Clip,
  name: string,
  id: string,
): NicheTemplate | null {
  const trimmedName = name.trim();
  if (!trimmedName || !id.trim()) return null;
  const preset = clip.captionStyle?.preset;
  return {
    id,
    name: trimmedName,
    description: "Modelo salvo a partir das suas configurações.",
    captionPreset:
      preset && (CAPTION_PRESET_IDS as readonly string[]).includes(preset)
        ? preset
        : DEFAULT_CAPTION_STYLE.preset,
    videoMode: videoModeFromLegacy(clip),
    videoAdjust: normalizeVideoAdjust(clip.videoAdjust),
    hookEnabled: clip.hookEnabled ?? true,
    hookSegmentEnabled: clip.hookSegmentEnabled ?? false,
    cleanupEnabled: clip.cleanup?.enabled ?? false,
    custom: true,
  };
}

/** Chave dos modelos personalizados no navegador (valem em outros projetos). */
export const CUSTOM_NICHE_TEMPLATES_STORAGE_KEY =
  "corta-ai:custom-niche-templates";

/** Lê os modelos salvos de um texto guardado; texto inválido vira lista vazia. */
export function parseCustomNicheTemplates(
  raw: string | null | undefined,
): NicheTemplate[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.filter((item): item is NicheTemplate => {
      if (!isNicheTemplate(item) || seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    });
  } catch {
    return [];
  }
}

/** Serializa só modelos válidos, para guardar no navegador. */
export function serializeCustomNicheTemplates(
  templates: NicheTemplate[],
): string {
  return JSON.stringify(templates.filter(isNicheTemplate));
}

/** Acrescenta (ou substitui, pelo id) um modelo salvo. */
export function upsertCustomNicheTemplate(
  templates: NicheTemplate[],
  template: NicheTemplate,
): NicheTemplate[] {
  if (!isNicheTemplate(template)) return templates;
  const rest = templates.filter((item) => item.id !== template.id);
  return [...rest, { ...template, custom: true }];
}

/** Remove um modelo salvo pelo id. */
export function removeCustomNicheTemplate(
  templates: NicheTemplate[],
  id: string,
): NicheTemplate[] {
  return templates.filter((item) => item.id !== id);
}
