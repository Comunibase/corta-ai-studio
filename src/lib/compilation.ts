// Compilado inteligente (Premium): lógica pura de montagem da sequência.
// Sem DOM aqui — prévia/exportação ficam em compilation-export.ts e a
// persistência local em compilation-storage.ts. Assim tudo isto é testável.

import type { Clip } from "./clips";

export type CompilationTransition = "cut" | "fade" | "zoom" | "slide";
export type CompilationFormat = "9:16" | "16:9" | "1:1";
export type CompilationMode = "long-video" | "ready-cuts";
export type CompilationOrder = "score" | "original";

export const COMPILATION_TRANSITIONS: {
  value: CompilationTransition;
  label: string;
  hint: string;
}[] = [
  { value: "cut", label: "Corte seco", hint: "Troca direta, ritmo de edição clássica" },
  { value: "fade", label: "Fade", hint: "Um trecho dissolve no outro" },
  { value: "zoom", label: "Zoom de impacto", hint: "O próximo trecho entra com zoom rápido" },
  { value: "slide", label: "Deslize", hint: "Um trecho empurra o outro para o lado" },
];

export const COMPILATION_FORMATS: { value: CompilationFormat; label: string }[] = [
  { value: "9:16", label: "Vertical 9:16" },
  { value: "16:9", label: "Horizontal 16:9" },
  { value: "1:1", label: "Quadrado 1:1" },
];

/** Mesmos limites atuais do envio de um vídeo (ver tela inicial). */
export const COMPILATION_MAX_FILE_MB = 600;
export const COMPILATION_MAX_FILE_SECONDS = 30 * 60;
export const DEFAULT_TRANSITION_SECONDS = 0.5;
export const TARGET_RMS = 0.18;

export interface CompilationCaption {
  /** Segundos relativos ao início do trecho. */
  start: number;
  end: number;
  text: string;
}

export interface CompilationSegment {
  id: string;
  sourceId: string;
  title: string;
  /** Início/fim dentro do arquivo de origem, em segundos. */
  start: number;
  end: number;
  /** Nota da IA quando existe; null = sem nota (nunca inventamos uma). */
  score: number | null;
  /** Transição de entrada deste trecho (ignorada no primeiro). */
  transition: CompilationTransition;
  /** Ganho de volume já normalizado (1 = original). */
  gain: number;
  captions: CompilationCaption[];
}

export interface CompilationSourceMeta {
  id: string;
  name: string;
  size: number;
  type: string;
  duration: number;
}

export interface CompilationProject {
  id: string;
  name: string;
  mode: CompilationMode;
  format: CompilationFormat;
  transition: CompilationTransition;
  transitionDuration: number;
  hookText: string;
  showCaptions: boolean;
  normalizeVolume: boolean;
  targetDuration: number | null;
  order: CompilationOrder;
  segments: CompilationSegment[];
  sources: CompilationSourceMeta[];
  createdAt: number;
  updatedAt: number;
}

export function createCompilationProject(
  partial: Partial<CompilationProject> = {},
): CompilationProject {
  const now = Date.now();
  return {
    id: partial.id ?? `compilado-${now.toString(36)}`,
    name: partial.name ?? "Meu compilado",
    mode: partial.mode ?? "ready-cuts",
    format: partial.format ?? "9:16",
    transition: partial.transition ?? "fade",
    transitionDuration: partial.transitionDuration ?? DEFAULT_TRANSITION_SECONDS,
    hookText: partial.hookText ?? "",
    showCaptions: partial.showCaptions ?? true,
    normalizeVolume: partial.normalizeVolume ?? true,
    targetDuration: partial.targetDuration ?? null,
    order: partial.order ?? "score",
    segments: partial.segments ?? [],
    sources: partial.sources ?? [],
    createdAt: partial.createdAt ?? now,
    updatedAt: partial.updatedAt ?? now,
  };
}

export function segmentDuration(segment: Pick<CompilationSegment, "start" | "end">): number {
  return Math.max(0, segment.end - segment.start);
}

/** Duração real da transição entre dois trechos (0 no corte seco). */
export function effectiveTransitionDuration(
  previous: CompilationSegment,
  next: CompilationSegment,
  transitionDuration: number,
): number {
  if (next.transition === "cut" || transitionDuration <= 0) return 0;
  return Math.min(transitionDuration, segmentDuration(previous) / 2, segmentDuration(next) / 2);
}

export interface TimelineEntry {
  segment: CompilationSegment;
  index: number;
  /** Quando o trecho começa a tocar no compilado (s). */
  startAt: number;
  /** Quando o trecho termina no compilado (s). */
  endAt: number;
  /** Início da transição de entrada (igual a startAt no corte seco). */
  transitionStartAt: number;
  transitionDuration: number;
}

/**
 * Linha do tempo do compilado: a transição sobrepõe o fim do trecho
 * anterior e o começo do próximo, então a duração total desconta as
 * sobreposições (nada de trecho esticado além do que foi escolhido).
 */
export function buildTimeline(
  segments: CompilationSegment[],
  transitionDuration: number,
): TimelineEntry[] {
  const entries: TimelineEntry[] = [];
  let cursor = 0;
  segments.forEach((segment, index) => {
    const duration = segmentDuration(segment);
    const overlap =
      index === 0
        ? 0
        : effectiveTransitionDuration(segments[index - 1]!, segment, transitionDuration);
    const startAt = index === 0 ? 0 : cursor - overlap;
    const endAt = startAt + duration;
    entries.push({
      segment,
      index,
      startAt,
      endAt,
      transitionStartAt: startAt,
      transitionDuration: overlap,
    });
    cursor = endAt;
  });
  return entries;
}

export function totalDuration(segments: CompilationSegment[], transitionDuration: number): number {
  const timeline = buildTimeline(segments, transitionDuration);
  return timeline.length ? timeline[timeline.length - 1]!.endAt : 0;
}

/** Converte cortes já escolhidos pela IA em trechos do compilado. */
export function clipsToSegments(
  clips: Clip[],
  sourceId: string,
  transition: CompilationTransition,
): CompilationSegment[] {
  return clips.map((clip) => ({
    id: `trecho-${clip.id}`,
    sourceId,
    title: clip.title || clip.hook || "Trecho sem título",
    start: clip.start,
    end: clip.end,
    score: typeof clip.score === "number" ? clip.score : null,
    transition,
    gain: 1,
    captions: (clip.captions ?? [])
      .map((cue) => ({
        start: Math.max(0, cue.start - clip.start),
        end: Math.min(clip.end - clip.start, cue.end - clip.start),
        text: cue.text,
      }))
      .filter((cue) => cue.end > cue.start && cue.text.trim().length > 0),
  }));
}

function byScore(a: CompilationSegment, b: CompilationSegment): number {
  const scoreA = a.score ?? -Infinity;
  const scoreB = b.score ?? -Infinity;
  if (scoreB !== scoreA) return scoreB - scoreA;
  return a.start - b.start;
}

function byOriginal(a: CompilationSegment, b: CompilationSegment): number {
  return a.start - b.start;
}

/**
 * Monta a sequência a partir dos cortes da IA: escolhe os trechos mais
 * fortes até caber na duração alvo (ou todos, se livre) e devolve na
 * ordem pedida — força/nota ou ordem original do vídeo.
 */
export function selectSegmentsForTarget(
  segments: CompilationSegment[],
  targetDuration: number | null,
  order: CompilationOrder,
  transitionDuration: number = DEFAULT_TRANSITION_SECONDS,
): CompilationSegment[] {
  const usable = segments.filter((segment) => segmentDuration(segment) > 0);
  if (!targetDuration || targetDuration <= 0) {
    return [...usable].sort(order === "score" ? byScore : byOriginal);
  }
  const ranked = [...usable].sort(byScore);
  const selected: CompilationSegment[] = [];
  for (const candidate of ranked) {
    const trial = [...selected, candidate];
    if (totalDuration(trial, transitionDuration) <= targetDuration) {
      selected.push(candidate);
    }
  }
  // Se nenhum trecho couber inteiro, o compilado não pode ficar vazio:
  // entra o trecho mais forte, mesmo passando um pouco do alvo.
  if (selected.length === 0 && ranked.length > 0) selected.push(ranked[0]!);
  return selected.sort(order === "score" ? byScore : byOriginal);
}

export interface OrderSuggestion {
  segments: CompilationSegment[];
  /** "score" = havia nota da IA; "upload" = manteve a ordem de envio. */
  basis: "score" | "upload";
}

/**
 * Sugestão de ordem para cortes prontos: só usa nota quando ela existe de
 * verdade. Sem transcrição/nota, mantém a ordem de envio (manual depois).
 */
export function suggestSegmentOrder(segments: CompilationSegment[]): OrderSuggestion {
  const hasScore = segments.some((segment) => segment.score !== null);
  if (!hasScore) return { segments: [...segments], basis: "upload" };
  return { segments: [...segments].sort(byScore), basis: "score" };
}

export function moveSegment(
  segments: CompilationSegment[],
  id: string,
  direction: -1 | 1,
): CompilationSegment[] {
  const index = segments.findIndex((segment) => segment.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= segments.length) return segments;
  const next = [...segments];
  [next[index], next[target]] = [next[target]!, next[index]!];
  return next;
}

export function reorderSegment(
  segments: CompilationSegment[],
  fromIndex: number,
  toIndex: number,
): CompilationSegment[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= segments.length ||
    toIndex >= segments.length ||
    fromIndex === toIndex
  ) {
    return segments;
  }
  const next = [...segments];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved!);
  return next;
}

export function removeSegment(segments: CompilationSegment[], id: string): CompilationSegment[] {
  return segments.filter((segment) => segment.id !== id);
}

export function applyTransitionToAll(
  segments: CompilationSegment[],
  transition: CompilationTransition,
): CompilationSegment[] {
  return segments.map((segment) => ({ ...segment, transition }));
}

export interface TransitionLayer {
  alpha: number;
  scale: number;
  offsetX: number;
}

export interface TransitionFrame {
  outgoing: TransitionLayer;
  incoming: TransitionLayer;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function easeInOut(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

/**
 * Geometria de um quadro da transição: como desenhar o trecho que sai e o
 * que entra. Usado igual no canvas do export e na prévia.
 */
export function transitionFrame(
  transition: CompilationTransition,
  progress: number,
  width: number,
): TransitionFrame {
  const p = easeInOut(progress);
  switch (transition) {
    case "fade":
      return {
        outgoing: { alpha: 1, scale: 1, offsetX: 0 },
        incoming: { alpha: p, scale: 1, offsetX: 0 },
      };
    case "zoom":
      return {
        outgoing: { alpha: 1 - p, scale: 1 - 0.08 * p, offsetX: 0 },
        incoming: { alpha: p, scale: 1.35 - 0.35 * p, offsetX: 0 },
      };
    case "slide":
      return {
        outgoing: { alpha: 1, scale: 1, offsetX: -p * width },
        incoming: { alpha: 1, scale: 1, offsetX: (1 - p) * width },
      };
    case "cut":
    default:
      return {
        outgoing: { alpha: 0, scale: 1, offsetX: 0 },
        incoming: { alpha: 1, scale: 1, offsetX: 0 },
      };
  }
}

export function formatDimensions(
  format: CompilationFormat,
  resolution: 720 | 1080 = 1080,
): { width: number; height: number } {
  if (format === "16:9") return { width: Math.round((resolution * 16) / 9), height: resolution };
  if (format === "1:1") return { width: resolution, height: resolution };
  return { width: resolution, height: Math.round((resolution * 16) / 9) };
}

export interface FitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Retângulo para encaixar o vídeo no quadro (cover preenche, contain cabe). */
export function fitRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  mode: "cover" | "contain",
): FitRect {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    return { x: 0, y: 0, width: targetWidth, height: targetHeight };
  }
  const scale =
    mode === "cover"
      ? Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight)
      : Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return { x: (targetWidth - width) / 2, y: (targetHeight - height) / 2, width, height };
}

/** RMS (volume médio) de amostras de áudio entre -1 e 1. */
export function rmsFromSamples(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i] ?? 0;
    sum += v * v;
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Ganho simples para igualar o volume entre trechos: leva o RMS do trecho
 * até o alvo, limitado para não estourar nem sumir com o áudio.
 */
export function normalizationGain(rms: number, targetRms: number = TARGET_RMS): number {
  if (!Number.isFinite(rms) || rms <= 0.001) return 1;
  const gain = targetRms / rms;
  return Math.min(4, Math.max(0.25, gain));
}

export function captionAt(
  segment: CompilationSegment,
  localTime: number,
): CompilationCaption | null {
  return segment.captions.find((cue) => localTime >= cue.start && localTime < cue.end) ?? null;
}

export function formatCompilationDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes);
  const ss = String(rest).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Valida um arquivo de corte pronto com os mesmos limites do envio atual. */
export function validateCompilationUpload(file: {
  name: string;
  size: number;
  type: string;
  duration?: number;
}): string | null {
  if (file.type && !file.type.startsWith("video/")) {
    return `"${file.name}" não é um arquivo de vídeo.`;
  }
  if (file.size > COMPILATION_MAX_FILE_MB * 1024 * 1024) {
    return `"${file.name}" passa do limite de ${COMPILATION_MAX_FILE_MB} MB por arquivo.`;
  }
  if (file.duration !== undefined && file.duration > COMPILATION_MAX_FILE_SECONDS) {
    return `"${file.name}" passa do limite de 30 minutos por arquivo.`;
  }
  if (file.duration !== undefined && (!Number.isFinite(file.duration) || file.duration <= 0)) {
    return `Não consegui ler a duração de "${file.name}".`;
  }
  return null;
}

const TRANSITIONS: CompilationTransition[] = ["cut", "fade", "zoom", "slide"];
const FORMATS: CompilationFormat[] = ["9:16", "16:9", "1:1"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function sanitizeSegment(value: unknown): CompilationSegment | null {
  if (!isRecord(value)) return null;
  const start = asNumber(value["start"], NaN);
  const end = asNumber(value["end"], NaN);
  if (typeof value["id"] !== "string" || typeof value["sourceId"] !== "string") return null;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || start < 0) {
    return null;
  }
  const captions = Array.isArray(value["captions"])
    ? value["captions"]
        .filter(isRecord)
        .map((cue) => ({
          start: asNumber(cue["start"], 0),
          end: asNumber(cue["end"], 0),
          text: typeof cue["text"] === "string" ? cue["text"] : "",
        }))
        .filter((cue) => cue["end"] > cue["start"] && cue["text"].length > 0)
    : [];
  return {
    id: value["id"],
    sourceId: value["sourceId"],
    title: typeof value["title"] === "string" ? value["title"] : "Trecho sem título",
    start,
    end,
    score:
      typeof value["score"] === "number" && Number.isFinite(value["score"]) ? value["score"] : null,
    transition: TRANSITIONS.includes(value["transition"] as CompilationTransition)
      ? (value["transition"] as CompilationTransition)
      : "fade",
    gain: Math.min(4, Math.max(0.25, asNumber(value["gain"], 1))),
    captions,
  };
}

export interface CompilationValidation {
  ok: boolean;
  errors: string[];
  project: CompilationProject | null;
}

/** Valida (e saneia) um compilado vindo do armazenamento local. */
export function validateCompilation(value: unknown): CompilationValidation {
  const errors: string[] = [];
  if (!isRecord(value)) {
    return { ok: false, errors: ["Compilado inválido."], project: null };
  }
  const segments = Array.isArray(value["segments"])
    ? value["segments"].map(sanitizeSegment).filter((s): s is CompilationSegment => s !== null)
    : [];
  if (segments.length === 0) errors.push("O compilado precisa de pelo menos um trecho.");
  const sources = Array.isArray(value["sources"])
    ? value["sources"]
        .filter(isRecord)
        .map((source) => ({
          id: typeof source["id"] === "string" ? source["id"] : "",
          name: typeof source["name"] === "string" ? source["name"] : "Vídeo",
          size: asNumber(source["size"], 0),
          type: typeof source["type"] === "string" ? source["type"] : "video/mp4",
          duration: asNumber(source["duration"], 0),
        }))
        .filter((source) => source["id"].length > 0)
    : [];
  const sourceIds = new Set(sources.map((source) => source["id"]));
  if (segments.some((segment) => !sourceIds.has(segment.sourceId))) {
    errors.push("Algum trecho aponta para um arquivo que não está salvo.");
  }
  if (errors.length > 0) return { ok: false, errors, project: null };
  const project = createCompilationProject({
    id: typeof value["id"] === "string" ? value["id"] : `compilado-${Date.now().toString(36)}`,
    name:
      typeof value["name"] === "string" && value["name"].trim() ? value["name"] : "Meu compilado",
    mode: value["mode"] === "long-video" ? "long-video" : "ready-cuts",
    format: FORMATS.includes(value["format"] as CompilationFormat)
      ? (value["format"] as CompilationFormat)
      : "9:16",
    transition: TRANSITIONS.includes(value["transition"] as CompilationTransition)
      ? (value["transition"] as CompilationTransition)
      : "fade",
    transitionDuration: Math.min(
      2,
      Math.max(0, asNumber(value["transitionDuration"], DEFAULT_TRANSITION_SECONDS)),
    ),
    hookText: typeof value["hookText"] === "string" ? value["hookText"].slice(0, 120) : "",
    showCaptions: value["showCaptions"] !== false,
    normalizeVolume: value["normalizeVolume"] !== false,
    targetDuration:
      typeof value["targetDuration"] === "number" && value["targetDuration"] > 0
        ? value["targetDuration"]
        : null,
    order: value["order"] === "original" ? "original" : "score",
    segments,
    sources,
    createdAt: asNumber(value["createdAt"], Date.now()),
    updatedAt: asNumber(value["updatedAt"], Date.now()),
  });
  return { ok: true, errors: [], project };
}

export function serializeCompilation(project: CompilationProject): string {
  return JSON.stringify(project);
}

export function deserializeCompilation(raw: string): CompilationValidation {
  try {
    return validateCompilation(JSON.parse(raw));
  } catch {
    return { ok: false, errors: ["Compilado salvo está corrompido."], project: null };
  }
}
