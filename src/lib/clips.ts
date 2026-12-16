import type { SceneSegment } from "./scene-adjust";
import { getCropXAtTime } from "./crop-edit";import type { ClipCleanup } from "./cleanup";export type { ClipCleanup, KeepRange } from "./cleanup";
import { isCaptionPresetId, isLegacyCaptionPresetId, type CaptionPresetId } from "./caption-presets";

// Browser-safe shared types and pure helpers for clips and transcripts.

export type Segment = { start: number; end: number; text: string }; export type HookSegment = { start: number; end: number }; export const HOOK_SEGMENT_MIN_SECONDS = 1.5; export const HOOK_SEGMENT_MAX_SECONDS = 5; export function isHookSegment(value: unknown, clipStart: number, clipEnd: number): value is HookSegment { if (!value || typeof value !== "object") return false; const segment = value as { start?: unknown; end?: unknown }; if (typeof segment.start !== "number" || typeof segment.end !== "number") return false; if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end)) return false; if (segment.end <= segment.start) return false; if (segment.start < clipStart || segment.end > clipEnd) return false; const duration = segment.end - segment.start; return duration >= HOOK_SEGMENT_MIN_SECONDS && duration <= HOOK_SEGMENT_MAX_SECONDS; }

export type ClipAudioSettings = {
  includeOriginal: boolean;
  originalVolume: number;
  originalFadeIn: number;
  originalFadeOut: number;
  backgroundMusic?: Blob | undefined;
  backgroundMusicName?: string | undefined;
  backgroundMusicOffset?: number | undefined;
  backgroundVolume: number;
  backgroundFadeIn: number;
  backgroundFadeOut: number;
  narration?: Blob | undefined;
  narrationName?: string | undefined;
  narrationSourceOffset?: number | undefined;
  narrationDuration?: number | undefined;
  narrationVolume: number;
  narrationOffset: number;
  narrationFadeIn: number;
  narrationFadeOut: number;
  duckMusicDuringNarration: boolean;
  normalizeVolume?: boolean | undefined;  censorProfanity?: boolean | undefined;  censorMode?: "beep" | "silence" | undefined;  censorExcluded?: string[] | undefined;
};

export const DEFAULT_CLIP_AUDIO_SETTINGS: ClipAudioSettings = {
  includeOriginal: true,
  originalVolume: 100,
  originalFadeIn: 0,
  originalFadeOut: 0,
  backgroundVolume: 20,
  backgroundFadeIn: 0,
  backgroundFadeOut: 0,
  narrationVolume: 100,
  narrationOffset: 0,
  narrationFadeIn: 0,
  narrationFadeOut: 0,
  duckMusicDuringNarration: false,
};

export type ClipCameraAngle = { id: string; name: string; file: Blob; syncOffset: number };
export type ClipCameraSwitch = { at: number; angleId: string; transitionDuration?: number | undefined };
export type CropKeyframe = { at: number; x: number; easing?: "linear" | "ease-in-out" | "hold" | undefined };
export type ClipFramingMode = "full" | "focus";
export const DEFAULT_CLIP_FRAMING_MODE: ClipFramingMode = "full";
export type VideoMode = "blurred" | "cropped" | "original";

export const DEFAULT_VIDEO_MODE: VideoMode = "blurred";

// Ajuste fino estilo próprio: campos opcionais no Clip, padrões = comportamento atual.
/** Passo 56: enquadramentos de cena além de desfocado/recortado/original. */
export type SceneLayout = "padrao" | "dividida" | "titulo" | "gradiente" | "zoom";

export const SCENE_LAYOUT_OPTIONS: Array<{
  value: SceneLayout;
  label: string;
  hint: string;
}> = [
  { value: "padrao", label: "Padrão", hint: "Usa o modo de vídeo acima" },
  { value: "dividida", label: "Tela dividida", hint: "Duas pessoas, uma em cada metade" },
  { value: "titulo", label: "Com título", hint: "Faixa de título no topo" },
  { value: "gradiente", label: "Fundo gradiente", hint: "Vídeo sobre gradiente da marca" },
  { value: "zoom", label: "Zoom dinâmico", hint: "Aproxima aos poucos durante o corte" },
];

export function splitHalfAdjust(clip: Pick<Clip, "splitTopOffsetX" | "splitTopOffsetY" | "splitTopZoom" | "splitBottomOffsetX" | "splitBottomOffsetY" | "splitBottomZoom">, half: "top" | "bottom"): { offsetX: number; offsetY: number; zoom: number } { const clampOffset = (value: number | undefined) => Math.max(-50, Math.min(50, Number.isFinite(value) ? (value as number) : 0)); const clampZoom = (value: number | undefined) => Math.max(1, Math.min(2, Number.isFinite(value) ? (value as number) : 1)); return half === "top" ? { offsetX: clampOffset(clip.splitTopOffsetX), offsetY: clampOffset(clip.splitTopOffsetY), zoom: clampZoom(clip.splitTopZoom) } : { offsetX: clampOffset(clip.splitBottomOffsetX), offsetY: clampOffset(clip.splitBottomOffsetY), zoom: clampZoom(clip.splitBottomZoom) }; } export function normalizeSceneLayout(valor: unknown): SceneLayout {
  return SCENE_LAYOUT_OPTIONS.some((o) => o.value === valor)
    ? (valor as SceneLayout)
    : "padrao";
}

/** Passo 57: fundo/recorte atrás do texto do gancho escrito. */
export type HookBackground =
  | "nenhum"
  | "jornal"
  | "faixa-vermelha"
  | "papel-rasgado"
  | "faixa-preta"
  | "marca-texto"
  | "balao"
  | "gradiente";

export const HOOK_BACKGROUND_OPTIONS: Array<{
  value: HookBackground;
  label: string;
  background: string;
  color: string;
}> = [
  { value: "nenhum", label: "Sem fundo", background: "transparent", color: "#ffffff" },
  { value: "jornal", label: "Jornal creme", background: "#f5ecd7", color: "#1f2937" },
  { value: "faixa-vermelha", label: "Faixa vermelha", background: "#dc2626", color: "#ffffff" },
  { value: "papel-rasgado", label: "Papel rasgado", background: "#fff7ed", color: "#292524" },
  { value: "faixa-preta", label: "Faixa preta", background: "#000000", color: "#ffffff" },
  { value: "marca-texto", label: "Marca-texto", background: "#fde047", color: "#1f2937" },
  { value: "balao", label: "Balão", background: "#ffffff", color: "#111827" },
  {
    value: "gradiente",
    label: "Gradiente",
    background: "linear-gradient(90deg,#7c3aed,#db2777)",
    color: "#ffffff",
  },
];

export function normalizeHookBackground(valor: unknown): HookBackground {
  return HOOK_BACKGROUND_OPTIONS.some((o) => o.value === valor)
    ? (valor as HookBackground)
    : "nenhum";
}

export function hookBackgroundOption(valor: unknown) {
  const normalizado = normalizeHookBackground(valor);
  return HOOK_BACKGROUND_OPTIONS.find((o) => o.value === normalizado)!;
}

export type ImageEffect = "none" | "pb" | "sombrio" | "filme-antigo" | "vinheta" | "grao" | "glitch" | "zoom-impacto";
export type VideoAdjust = {
  zoom: number;
  offsetX: number;
  offsetY: number;
  foregroundScale: number;
  blurStrength: number;
  backgroundDarken: number; brightness: number; contrast: number; saturation: number;
  effect?: ImageEffect; speed: number;
  backgroundColor?: string | undefined;
};
export const DEFAULT_VIDEO_ADJUST: VideoAdjust = {
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  foregroundScale: 100,
  blurStrength: 32,
  backgroundDarken: 35, brightness: 100, contrast: 100, saturation: 100, speed: 1,
};
function clampVideoAdjustNumber(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : fallback;
}
export function normalizeVideoAdjust(value: unknown): VideoAdjust {
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const color =
    typeof raw["backgroundColor"] === "string" &&
    /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(raw["backgroundColor"].trim())
      ? raw["backgroundColor"].trim()
      : undefined;
  return {
    zoom: clampVideoAdjustNumber(raw["zoom"], 1, 2.5, DEFAULT_VIDEO_ADJUST.zoom),
    offsetX: clampVideoAdjustNumber(raw["offsetX"], -50, 50, DEFAULT_VIDEO_ADJUST.offsetX),
    offsetY: clampVideoAdjustNumber(raw["offsetY"], -50, 50, DEFAULT_VIDEO_ADJUST.offsetY),
    foregroundScale: clampVideoAdjustNumber(raw["foregroundScale"], 50, 100, DEFAULT_VIDEO_ADJUST.foregroundScale),
    blurStrength: clampVideoAdjustNumber(raw["blurStrength"], 0, 60, DEFAULT_VIDEO_ADJUST.blurStrength),
    backgroundDarken: clampVideoAdjustNumber(raw["backgroundDarken"], 0, 80, DEFAULT_VIDEO_ADJUST.backgroundDarken),
    brightness: clampVideoAdjustNumber(raw["brightness"], 50, 150, DEFAULT_VIDEO_ADJUST.brightness), contrast: clampVideoAdjustNumber(raw["contrast"], 50, 150, DEFAULT_VIDEO_ADJUST.contrast), saturation: clampVideoAdjustNumber(raw["saturation"], 0, 200, DEFAULT_VIDEO_ADJUST.saturation), speed: clampVideoAdjustNumber(raw["speed"], 0.5, 2, DEFAULT_VIDEO_ADJUST.speed), ...(color ? { backgroundColor: color } : {}), ...(["none", "pb", "sombrio", "filme-antigo", "vinheta", "grao", "glitch", "zoom-impacto"].includes(raw["effect"] as string) ? { effect: raw["effect"] as ImageEffect } : {}),
  };
}
export function videoAdjustScale(adjust: VideoAdjust, mode: VideoMode): number {
  return adjust.zoom * (mode === "blurred" ? adjust.foregroundScale / 100 : 1);
}
export function videoAdjustTransform(value: unknown, mode: VideoMode): string {
  const adjust = normalizeVideoAdjust(value);
  return (
    "translate(" + adjust.offsetX + "%, " + adjust.offsetY + "%) scale(" + videoAdjustScale(adjust, mode) + ")"
  );
}
export type FramedVideoRect = { x: number; y: number; width: number; height: number };
// Mesma matemática na prévia (transform) e no canvas de exportação.
// No Recortado, cropX (manual, keyframes ou seguir rosto) combina com offset manual.
export function framedVideoRect(input: {
  canvasWidth: number;
  canvasHeight: number;
  sourceWidth: number;
  sourceHeight: number;
  mode: VideoMode;
  cropX?: number | undefined;
  adjust?: unknown;
}): FramedVideoRect {
  const adjust = normalizeVideoAdjust(input.adjust);
  const base =
    input.mode === "cropped"
      ? Math.max(input.canvasWidth / input.sourceWidth, input.canvasHeight / input.sourceHeight)
      : Math.min(input.canvasWidth / input.sourceWidth, input.canvasHeight / input.sourceHeight);
  const scale = base * videoAdjustScale(adjust, input.mode);
  const width = input.sourceWidth * scale;
  const height = input.sourceHeight * scale;
  const cropX = clampVideoAdjustNumber(input.cropX, 0, 100, 50);
  const x =
    (input.mode === "cropped"
      ? (input.canvasWidth - width) * (cropX / 100)
      : (input.canvasWidth - width) / 2) +
    (adjust.offsetX / 100) * input.canvasWidth;
  const y = (input.canvasHeight - height) / 2 + (adjust.offsetY / 100) * input.canvasHeight;
  return { x, y, width, height };
}

export function isVideoMode(value: unknown): value is VideoMode {
  return value === "blurred" || value === "cropped" || value === "original";
}

export type ClipOrientation = "vertical" | "horizontal" | "square";
export const DEFAULT_CLIP_ORIENTATION: ClipOrientation = "vertical";

export function isClipFramingMode(value: unknown): value is ClipFramingMode {
  return value === "full" || value === "focus";
}

export function isClipOrientation(value: unknown): value is ClipOrientation {
  return value === "vertical" || value === "horizontal" || value === "square";
}

export function videoModeFromLegacy(clip: Pick<Clip, "videoMode" | "orientation" | "framingMode">): VideoMode {
  if (isVideoMode(clip.videoMode)) return clip.videoMode;
  if (clip.orientation === "horizontal") return "original";
  if (clip.framingMode === "focus") return "cropped";
  return "blurred";
}

export function applyVideoMode(clip: Clip, mode: VideoMode): Clip {
  if (mode === "blurred") return { ...clip, videoMode: mode, orientation: clip.orientation ?? DEFAULT_CLIP_ORIENTATION, framingMode: "full" };
  if (mode === "cropped") return { ...clip, videoMode: mode, orientation: clip.orientation ?? DEFAULT_CLIP_ORIENTATION, framingMode: "focus" };
  return { ...clip, videoMode: mode, orientation: clip.orientation ?? DEFAULT_CLIP_ORIENTATION, framingMode: clip.framingMode ?? "full" };
}

export type ClipBrollOverlay = { id: string; name: string; file: Blob; start: number; end: number; sourceOffset: number; layout: "pip" | "full"; scale: number; transitionIn: number; transitionOut: number };

export type Clip = {
  cameraAngles?: ClipCameraAngle[] | undefined;
  cameraSwitches?: ClipCameraSwitch[] | undefined;
  brollOverlays?: ClipBrollOverlay[] | undefined;
  cropX?: number | undefined;
  cropKeyframes?: CropKeyframe[] | undefined;
  framingMode?: ClipFramingMode | undefined;
  orientation?: ClipOrientation | undefined;
  videoMode?: VideoMode | undefined;
  sceneLayout?: SceneLayout | undefined; splitTopOffsetX?: number | undefined; splitTopOffsetY?: number | undefined; splitTopZoom?: number | undefined; splitBottomOffsetX?: number | undefined; splitBottomOffsetY?: number | undefined; splitBottomZoom?: number | undefined;
  sceneTitle?: string | undefined;
  videoAdjust?: VideoAdjust | undefined; scenes?: SceneSegment[] | undefined;
  wordTimings?: TimedWord[] | undefined;
  audioSettings?: ClipAudioSettings | undefined;
  id: string;
  title: string;
  hook: string;  hookEnabled?: boolean | undefined;
  hookBackground?: HookBackground | undefined;
  exportUrl?: string | undefined; hookSegment?: HookSegment | undefined;
  hookEffect?: ImageEffect;
  brandText?: string; hookSegmentEnabled?: boolean | undefined; cleanup?: ClipCleanup | undefined;
  start: number;
  end: number;
  score: number;
  reason: string;
  hashtags: string[];
  captions?: CaptionCue[] | undefined;
  captionStyle?: CaptionStyle | undefined;
};

export const MIN_CLIP_SECONDS = 10;
export const MAX_CLIP_SECONDS = 90;
export const MAX_CLIPS = 24;

export function clipTimedWordsToRange(words: TimedWord[] | undefined, start: number, end: number): TimedWord[] | undefined {
  if (words === undefined) return undefined;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return [];
  return words.flatMap((word) => {
    if (word.end <= start || word.start >= end) return [];
    const clippedStart = Math.max(start, word.start);
    const clippedEnd = Math.min(end, word.end);
    return clippedEnd - clippedStart >= 0.05 ? [{ ...word, start: clippedStart, end: clippedEnd }] : [];
  });
}

function isCropTrimBoundarySafe(keyframes: CropKeyframe[] | undefined, boundary: number, clipStart: number): boolean {
  if (!keyframes?.length || keyframes.some((frame) => frame.at === boundary)) return true;
  const previous = [...keyframes].filter((frame) => frame.at < boundary).sort((a, b) => b.at - a.at)[0];
  const next = [...keyframes].filter((frame) => frame.at > boundary).sort((a, b) => a.at - b.at)[0];
  const segmentStart = previous?.at ?? clipStart;
  return !(next?.easing === "ease-in-out" && boundary > segmentStart && boundary < next.at);
}

function isCameraTrimBoundarySafe(switches: ClipCameraSwitch[] | undefined, boundary: number, edge: "start" | "end"): boolean {
  return (switches ?? []).every((item) => {
    const duration = item.transitionDuration ?? 0;
    if (duration <= 0) return true;
    return edge === "start"
      ? !(boundary >= item.at && boundary < item.at + duration)
      : !(boundary > item.at && boundary < item.at + duration);
  });
}

function isBrollTrimBoundarySafe(overlays: ClipBrollOverlay[] | undefined, boundary: number, edge: "start" | "end"): boolean {
  return (overlays ?? []).every((overlay) => {
    const duration = overlay.end - overlay.start;
    if (duration <= 0) return true;
    const fadeIn = Math.min(overlay.transitionIn, duration / 2);
    const fadeOut = Math.min(overlay.transitionOut, duration / 2);
    return edge === "start"
      ? !(boundary > overlay.start && boundary < overlay.start + fadeIn)
      : !(boundary > overlay.end - fadeOut && boundary < overlay.end);
  });
}

/** Move one trim edge while preserving the product's 10–90 second clip limits. */
/** Janela precisa dos sliders de início/fim: ao redor do corte (âncora capturada ao abrir o corte), nunca o vídeo inteiro. Se o corte atual sair da janela (passos finos/campo numérico), ela expande só o necessário para incluí-lo. */ export function clipTrimWindow(anchor: { start: number; end: number }, current: { start: number; end: number }, duration: number, marginSeconds = 15): { min: number; max: number } { const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : Math.max(anchor.end, current.end); const margin = Number.isFinite(marginSeconds) && marginSeconds > 0 ? marginSeconds : 15; const round2 = (value: number) => Math.round(value * 100) / 100; const anchorMin = anchor.start - margin; const anchorMax = anchor.end + margin; const min = round2(Math.max(0, current.start < anchorMin ? current.start - margin : anchorMin)); const max = round2(Math.min(safeDuration, current.end > anchorMax ? current.end + margin : anchorMax)); return max > min ? { min, max } : { min: 0, max: round2(Math.max(safeDuration, min + 1)) }; } export function adjustClipEdge(
  clip: Clip,
  edge: "start" | "end",
  delta: number,
  duration: number,
): Clip {
  if (!Number.isFinite(delta) || !Number.isFinite(duration) || duration < MIN_CLIP_SECONDS) return clip;
  const minLength = Math.min(MIN_CLIP_SECONDS, duration);
  const clampBroll = (nextStart: number, nextEnd: number) => clip.brollOverlays?.flatMap((overlay) => {
    if (overlay.end <= nextStart || overlay.start >= nextEnd) return [];
    const start = Math.max(nextStart, overlay.start);
    const end = Math.min(nextEnd, overlay.end);
    return [{
      ...overlay,
      start,
      end,
      sourceOffset: overlay.sourceOffset + (start - overlay.start),
      transitionIn: start > overlay.start ? 0 : overlay.transitionIn,
      transitionOut: end < overlay.end ? 0 : overlay.transitionOut,
    }];
  });
  const clampCaptions = (nextStart: number, nextEnd: number) => clip.captions?.flatMap((cue) => {
    if (cue.end <= nextStart || cue.start >= nextEnd) return [];
    const start = Math.max(nextStart, cue.start);
    const end = Math.min(nextEnd, cue.end);
    return end > start ? [{ ...cue, start, end }] : [];
  });
  const cropAnchor = (boundary: number) => {
    if (!clip.cropKeyframes?.length) return undefined;
    const exact = clip.cropKeyframes.find((frame) => frame.at === boundary);
    if (exact) return exact;
    const nextFrame = clip.cropKeyframes.filter((frame) => frame.at > boundary).sort((a, b) => a.at - b.at)[0];
    return { at: boundary, x: getCropXAtTime(clip.cropKeyframes, boundary, clip.cropX ?? 50, clip.start), ...(nextFrame?.easing ? { easing: nextFrame.easing } : {}) };
  };
  const clampCameraStart = (nextStart: number) => {
    if (!clip.cameraSwitches?.length) return clip.cameraSwitches;
    const active = [...clip.cameraSwitches].filter((item) => item.at <= nextStart).sort((a, b) => a.at - b.at).at(-1);
    return [...(active ? [{ ...active, at: nextStart, transitionDuration: 0 }] : []), ...clip.cameraSwitches.filter((item) => item.at > nextStart)];
  };
  const clampCameraEnd = (nextEnd: number) => clip.cameraSwitches?.filter((item) => item.at <= nextEnd).map((item) => ({
    ...item,
    transitionDuration: Math.min(item.transitionDuration ?? 0, Math.max(0, nextEnd - item.at)),
  }));
  const clampCropStart = (nextStart: number) => clip.cropKeyframes?.length
    ? [cropAnchor(nextStart)!, ...clip.cropKeyframes.filter((frame) => frame.at > nextStart)]
    : clip.cropKeyframes;
  const clampCropEnd = (nextEnd: number) => clip.cropKeyframes?.length
    ? [...clip.cropKeyframes.filter((frame) => frame.at < nextEnd), cropAnchor(nextEnd)!]
    : clip.cropKeyframes;
  const lowerStart = Math.max(0, clip.end - MAX_CLIP_SECONDS);
  const upperStart = Math.max(lowerStart, clip.end - minLength);
  const lowerEnd = Math.min(duration, clip.start + minLength);
  const upperEnd = Math.min(duration, clip.start + MAX_CLIP_SECONDS);
  if (edge === "start") {
    const nextStart = Math.max(lowerStart, Math.min(upperStart, clip.start + delta));
    const roundedStart = Math.round(nextStart * 10) / 10;
    if (roundedStart !== clip.start && (!isCropTrimBoundarySafe(clip.cropKeyframes, roundedStart, clip.start) ||
        !isCameraTrimBoundarySafe(clip.cameraSwitches, roundedStart, "start") ||
        !isBrollTrimBoundarySafe(clip.brollOverlays, roundedStart, "start"))) return clip;
    if (roundedStart === clip.start) return clip;
    return {
      ...clip,
      start: roundedStart,
      captions: clampCaptions(roundedStart, clip.end), hookSegment: isHookSegment(clip.hookSegment, roundedStart, clip.end) ? clip.hookSegment : undefined, hookSegmentEnabled: isHookSegment(clip.hookSegment, roundedStart, clip.end) ? clip.hookSegmentEnabled : undefined,
      brollOverlays: clampBroll(roundedStart, clip.end),
      wordTimings: clipTimedWordsToRange(clip.wordTimings, roundedStart, clip.end),
      cameraSwitches: clampCameraStart(roundedStart),
      cropKeyframes: clampCropStart(roundedStart), cleanup: undefined,
    };
  }
  // Floor the source boundary to a tenth before rounding; otherwise 10.09s
  // could become 10.1s and place the trim just outside the media.
  const minEnd = Math.round(lowerEnd * 10) / 10;
  const maxEnd = Math.min(Math.floor(duration * 10) / 10, Math.round(upperEnd * 10) / 10);
  const requestedEnd = Math.round((clip.end + delta) * 10) / 10;
  const nextEnd = Math.max(minEnd, Math.min(maxEnd, requestedEnd));
  if (nextEnd !== clip.end && (!isCropTrimBoundarySafe(clip.cropKeyframes, nextEnd, clip.start) ||
      !isCameraTrimBoundarySafe(clip.cameraSwitches, nextEnd, "end") ||
      !isBrollTrimBoundarySafe(clip.brollOverlays, nextEnd, "end"))) return clip;
  if (nextEnd === clip.end) return clip;
  return {
    ...clip,
    end: nextEnd,
    captions: clampCaptions(clip.start, nextEnd), hookSegment: isHookSegment(clip.hookSegment, clip.start, nextEnd) ? clip.hookSegment : undefined, hookSegmentEnabled: isHookSegment(clip.hookSegment, clip.start, nextEnd) ? clip.hookSegmentEnabled : undefined,
    brollOverlays: clampBroll(clip.start, nextEnd),
    wordTimings: clipTimedWordsToRange(clip.wordTimings, clip.start, nextEnd),
    cameraSwitches: clampCameraEnd(nextEnd),
    cropKeyframes: clampCropEnd(nextEnd), cleanup: undefined,
  };
}

export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(h ? 2 : 1, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

type RawClip = Omit<Clip, "id">;

/**
 * Clamp AI-suggested clips into the video bounds and allowed length,
 * drop invalid/duplicate ones, sort by score and cap the count.
 */
export function normalizeClips(raw: RawClip[], duration: number): Clip[] {
  if (!Number.isFinite(duration) || duration < MIN_CLIP_SECONDS) return [];
  const out: Clip[] = [];
  for (const c of [...raw].sort((a, b) => b.score - a.score)) {
    if (!Number.isFinite(c.start) || !Number.isFinite(c.end) || !Number.isFinite(c.score)) continue;
    if (typeof c.title !== "string" || typeof c.hook !== "string" || typeof c.reason !== "string") continue;
    if (!Array.isArray(c.hashtags) || !c.hashtags.every((tag) => typeof tag === "string")) continue;
    let start = Math.max(0, Math.min(c.start, duration));
    let end = Math.max(0, Math.min(c.end, duration));
    if (end < start) [start, end] = [end, start];
    if (end - start > MAX_CLIP_SECONDS) end = start + MAX_CLIP_SECONDS;
    if (end - start < MIN_CLIP_SECONDS) {
      end = Math.min(duration, start + MIN_CLIP_SECONDS);
      if (end - start < MIN_CLIP_SECONDS) start = Math.max(0, end - MIN_CLIP_SECONDS);
    }
    // Quantize to tenths without rounding the end beyond the actual source duration.
    end = Math.min(Math.round(end * 10) / 10, Math.floor(duration * 10) / 10);
    start = Math.round(start * 10) / 10;
    if (end - start < MIN_CLIP_SECONDS) {
      start = Math.max(0, Math.round((end - MIN_CLIP_SECONDS) * 10) / 10);
    }
    if (end - start < Math.min(MIN_CLIP_SECONDS, duration) - 0.001) continue;
    const overlapsHeavily = out.some((o) => {
      const overlap = Math.min(o.end, end) - Math.max(o.start, start);
      return overlap > 0.6 * Math.min(o.end - o.start, end - start);
    });
    if (overlapsHeavily) continue;
    out.push({
      ...c,
      id: `${Math.round(start * 10)}-${Math.round(end * 10)}`,
      start: Math.round(start * 10) / 10,
      end: Math.round(end * 10) / 10,
      score: Math.max(0, Math.min(100, Math.round(c.score))),
      videoMode: videoModeFromLegacy(c),
      hashtags: c.hashtags.slice(0, 5).map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")),
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, MAX_CLIPS);
}

/**
 * Select high-scoring clips while reserving slots across the full source timeline.
 * Candidates are expected to be normalized (valid bounds and overlap-filtered).
 */
export function selectClipsAcrossTimeline<T extends { start: number; end: number; score: number }>(
  clips: T[],
  maxClips: number,
  duration: number,
): T[] {
  if (!Number.isFinite(duration) || duration <= 0 || maxClips <= 0) return [];
  const limit = Math.min(Math.floor(maxClips), clips.length);
  if (limit <= 0) return [];

  const chronological = [...clips].sort((a, b) => a.start - b.start);
  const bucketCount = Math.min(limit, Math.max(4, Math.ceil(limit / 2)));
  const buckets: T[][] = Array.from({ length: bucketCount }, () => []);
  for (const clip of chronological) {
    const midpoint = (clip.start + clip.end) / 2;
    const index = Math.min(bucketCount - 1, Math.floor((midpoint / duration) * bucketCount));
    buckets[index]?.push(clip);
  }

  const selected: T[] = [];
  const selectedIds = new Set<T>();
  // Reserve one slot per populated time region before filling remaining slots by score.
  for (const bucket of buckets) {
    if (selected.length >= limit) break;
    const best = [...bucket].sort((a, b) => b.score - a.score)[0];
    if (best && !selectedIds.has(best)) {
      selected.push(best);
      selectedIds.add(best);
    }
  }

  for (const clip of [...clips].sort((a, b) => b.score - a.score)) {
    if (selected.length >= limit) break;
    if (!selectedIds.has(clip)) {
      selected.push(clip);
      selectedIds.add(clip);
    }
  }
  return selected.sort((a, b) => a.start - b.start);
}

export type TimedWord = { word: string; start: number; end: number };

/** Approximate per-word timing by spreading each segment's words across its time window by length. */
export function timeWords(segments: Segment[]): TimedWord[] {
  const words: TimedWord[] = [];
  for (const seg of segments) {
    const parts = seg.text.split(/\s+/).filter(Boolean);
    if (!parts.length) continue;
    const total = parts.reduce((n, w) => n + w.length + 1, 0);
    let t = seg.start;
    const span = seg.end - seg.start;
    for (const w of parts) {
      const d = (span * (w.length + 1)) / total;
      words.push({ word: w, start: t, end: t + d });
      t += d;
    }
  }
  return words;
}

/** Caption line (a few words) to show at time t. */
export function captionAt(words: TimedWord[], t: number, perLine = 3): string {
  const i = words.findIndex((w) => t >= w.start && t < w.end);
  if (i < 0) return "";
  const groupStart = i - (i % perLine);
  return words
    .slice(groupStart, groupStart + perLine)
    .map((w) => w.word)
    .join(" ");
}


export type TranscribedChunk = {
  index: number;
  start: number;
  end: number;
  segment: Segment | null;
};


export type CaptionCue = { start: number; end: number; text: string };
export type CaptionPreset = "creator" | "classic" | "minimal";
export type CaptionStyle = { preset: CaptionPresetId; fontSize: number; color: string; highlightColor?: string; backgroundColor: string; positionY: number; fontFamily: string; uppercase?: boolean; wordsPerCue?: number; animation?: "none" | "word-highlight" | "pop"   ; emoji?: boolean; enabled?: boolean;
};

export const DEFAULT_CAPTION_STYLE: CaptionStyle = { preset: "classica", fontSize: 84, color: "#FFFFFF", highlightColor: "#FFE600", backgroundColor: "#000000", positionY: 70, fontFamily: "Montserrat", uppercase: true, wordsPerCue: 3, animation: "word-highlight" };

export function validateCaptionStyle(style: CaptionStyle): boolean {
  return !!style && typeof style.preset === "string" && (isCaptionPresetId(style.preset) || isLegacyCaptionPresetId(style.preset)) && Number.isInteger(style.fontSize) && style.fontSize >= 40 && style.fontSize <= 120 && /^#[0-9a-fA-F]{6}$/.test(style.color) && /^#[0-9a-fA-F]{6}$/.test(style.backgroundColor) && Number.isInteger(style.positionY) && style.positionY >= 15 && style.positionY <= 90 && (style.highlightColor === undefined || /^#[0-9a-fA-F]{6}$/.test(style.highlightColor)) && typeof style.fontFamily === "string" && style.fontFamily.length > 0 && (style.uppercase === undefined || typeof style.uppercase === "boolean") && (style.wordsPerCue === undefined || (Number.isInteger(style.wordsPerCue) && style.wordsPerCue >= 2 && style.wordsPerCue <= 5)) && (style.animation === undefined || ["none", "word-highlight", "pop"].includes(style.animation));
}

export function adjustTimedWord(
  words: TimedWord[],
  index: number,
  edge: "start" | "end",
  value: number,
  clipStart: number,
  clipEnd: number,
): TimedWord[] {
  if (!Array.isArray(words) || !Number.isInteger(index) || index < 0 || index >= words.length ||
      !Number.isFinite(value) || !Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) return words;
  const word = words[index];
  if (!word || !Number.isFinite(word.start) || !Number.isFinite(word.end) || word.end - word.start < 0.05) return words;
  const previous = words[index - 1];
  const next = words[index + 1];
  const round = (n: number) => Math.round(n * 100) / 100;
  const updated = [...words];
  if (edge === "start") {
    const lower = Math.max(clipStart, previous?.end ?? clipStart);
    const start = round(Math.max(lower, Math.min(word.end - 0.05, value)));
    updated[index] = { ...word, start };
  } else {
    const upper = Math.min(clipEnd, next?.start ?? clipEnd);
    const end = round(Math.min(upper, Math.max(word.start + 0.05, value)));
    updated[index] = { ...word, end };
  }
  return updated;
}

export function normalizeCaptionText(text: string): string { return text.replace(/\s+/g, " ").replace(/([.!?…])(?=[^\s])/g, "$1 ").trim(); } export function dedupeTimedWords(words: TimedWord[]): TimedWord[] { return words.filter((item, index) => { const previous = words[index - 1]; return !(previous && previous.word.trim().toLocaleLowerCase("pt-BR") === item.word.trim().toLocaleLowerCase("pt-BR") && Math.abs(item.start - previous.start) <= 0.12); }); } export function buildCaptionCues(words: TimedWord[], wordsPerCue = 3): CaptionCue[] { words = dedupeTimedWords(words);
  if (!Number.isInteger(wordsPerCue) || wordsPerCue < 1 || wordsPerCue > 8) {
    throw new Error("A quantidade de palavras por legenda é inválida.");
  }
  const cues: CaptionCue[] = [];
  for (let index = 0; index < words.length; index += wordsPerCue) {
    const group = words.slice(index, index + wordsPerCue);
    const first = group[0];
    const last = group[group.length - 1];
    if (!first || !last || !Number.isFinite(first.start) || !Number.isFinite(last.end) || last.end < first.start) continue;
    const text = normalizeCaptionText(group.map((item) => item.word.trim()).filter(Boolean).join(" "));
    if (text) cues.push({ start: first.start, end: last.end, text });
  }
  return cues;
}

export function captionCueAt(cues: CaptionCue[], time: number): string {
  const cue = cues.find((item) => time >= item.start && time < item.end);
  return normalizeCaptionText(cue?.text ?? "");
}

export function validateCaptionCues(cues: CaptionCue[], clipStart = 0, clipEnd = Number.POSITIVE_INFINITY): boolean {
  if (!Array.isArray(cues) || cues.length > 3600 || !Number.isFinite(clipStart) || clipStart < 0 ||
      (clipEnd !== Number.POSITIVE_INFINITY && (!Number.isFinite(clipEnd) || clipEnd <= clipStart))) return false;
  let previousEnd = clipStart;
  for (const cue of cues) {
    if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) ||
        cue.start < clipStart || cue.end > clipEnd || cue.end <= cue.start || cue.start < previousEnd ||
        typeof cue.text !== "string" || cue.text.length > 240) return false;
    previousEnd = cue.end;
  }
  return true;
}


/** Adjust one caption boundary in tenths, keeping it inside the clip and adjacent cues. */
export function adjustCaptionCue(
  cues: CaptionCue[],
  index: number,
  edge: "start" | "end",
  value: number,
  clipStart: number,
  clipEnd: number,
): CaptionCue[] {
  if (!Array.isArray(cues) || !Number.isInteger(index) || index < 0 || index >= cues.length ||
      !Number.isFinite(value) || !Number.isFinite(clipStart) || !Number.isFinite(clipEnd) ||
      clipStart < 0 || clipEnd <= clipStart) return cues;
  const cue = cues[index];
  if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.end - cue.start < 0.1) return cues;
  const previous = cues[index - 1];
  const next = cues[index + 1];
  const lower = Math.max(clipStart, previous?.end ?? clipStart);
  const upper = Math.min(clipEnd, next?.start ?? clipEnd);
  const round = (n: number) => Math.round(n * 10) / 10;
  const updated = [...cues];
  if (edge === "start") {
    const start = round(Math.max(lower, Math.min(cue.end - 0.1, value)));
    updated[index] = { ...cue, start };
  } else {
    const end = round(Math.min(upper, Math.max(cue.start + 0.1, value)));
    updated[index] = { ...cue, end };
  }
  return updated;
}


/** Move a caption block horizontally while preserving its duration and neighboring gaps. */
export function moveCaptionCue(
  cues: CaptionCue[],
  index: number,
  delta: number,
  clipStart: number,
  clipEnd: number,
): CaptionCue[] {
  if (!Array.isArray(cues) || !Number.isInteger(index) || index < 0 || index >= cues.length ||
      !Number.isFinite(delta) || !Number.isFinite(clipStart) || !Number.isFinite(clipEnd) ||
      clipStart < 0 || clipEnd <= clipStart) return cues;
  const cue = cues[index];
  if (!cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) || cue.end - cue.start < 0.1) return cues;
  const duration = cue.end - cue.start;
  const lowerStart = Math.max(clipStart, cues[index - 1]?.end ?? clipStart);
  const upperStart = Math.min(clipEnd - duration, cues[index + 1]?.start !== undefined ? cues[index + 1]!.start - duration : clipEnd - duration);
  if (upperStart < lowerStart) return cues;
  const requestedShift = Math.round(delta * 10) / 10;
  const minShift = lowerStart - cue.start;
  const maxShift = upperStart - cue.start;
  const shift = Math.max(minShift, Math.min(maxShift, requestedShift));
  if (Math.abs(shift) < 0.000001) return cues;
  const updated = [...cues];
  updated[index] = { ...cue, start: Number((cue.start + shift).toFixed(10)), end: Number((cue.end + shift).toFixed(10)) };
  return updated;
}


/** Insert a manual caption in the next available gap at or after the playhead. */
export function insertCaptionCue(
  cues: CaptionCue[],
  at: number,
  clipStart: number,
  clipEnd: number,
): CaptionCue[] | null {
  if (!Array.isArray(cues) || !Number.isFinite(at) || !Number.isFinite(clipStart) ||
      !Number.isFinite(clipEnd) || clipStart < 0 || clipEnd - clipStart < 0.1) return null;
  const sorted = [...cues].sort((a, b) => a.start - b.start);
  if (sorted.some((cue) => !cue || !Number.isFinite(cue.start) || !Number.isFinite(cue.end) ||
      cue.start < clipStart || cue.end > clipEnd || cue.end - cue.start < 0.1)) return null;
  const requested = Math.max(clipStart, Math.min(clipEnd, at));
  let gapStart = clipStart;
  for (let index = 0; index <= sorted.length; index += 1) {
    const next = sorted[index];
    const gapEnd = next?.start ?? clipEnd;
    const start = Math.max(gapStart, requested);
    if (Math.round((gapEnd - start) * 10) >= 1) {
      const roundedStart = Math.round(start * 10) / 10;
      const end = Math.round(Math.min(gapEnd, roundedStart + 2) * 10) / 10;
      if (Math.round((end - roundedStart) * 10) >= 1) {
        const updated = [...sorted, { start: roundedStart, end, text: "Nova legenda" }];
        return updated.sort((a, b) => a.start - b.start);
      }
    }
    gapStart = Math.max(gapStart, next?.end ?? clipEnd);
  }
  return null;
}


/** Split a clip at an absolute media timestamp; both resulting parts must remain exportable. */
export function splitClipAt(clip: Clip, at: number): [Clip, Clip] | null {
  if (!clip || !Number.isFinite(at) || !Number.isFinite(clip.start) || !Number.isFinite(clip.end)) return null;
  const boundary = Math.round(at * 10) / 10;
  if (boundary - clip.start < MIN_CLIP_SECONDS || clip.end - boundary < MIN_CLIP_SECONDS || clip.end - clip.start > MAX_CLIP_SECONDS) return null;
  const audioSettings = clip.audioSettings;
  const elapsedAtSplit = boundary - clip.start;
  if (clip.cameraSwitches?.some((item) => {
    const transitionDuration = item.transitionDuration ?? 0;
    return transitionDuration > 0 && boundary >= item.at && boundary < item.at + transitionDuration;
  })) return null;
  if (clip.brollOverlays?.some((overlay) => {
    const duration = overlay.end - overlay.start;
    if (duration <= 0) return false;
    const fadeIn = Math.min(overlay.transitionIn, duration / 2);
    const fadeOut = Math.min(overlay.transitionOut, duration / 2);
    return (boundary > overlay.start && boundary < overlay.start + fadeIn) ||
      (boundary > overlay.end - fadeOut && boundary < overlay.end);
  })) return null;
  if (audioSettings) {
    const originalFadeIn = audioSettings.originalFadeIn ?? 0, originalFadeOut = audioSettings.originalFadeOut ?? 0;
    const backgroundFadeIn = audioSettings.backgroundFadeIn ?? 0, backgroundFadeOut = audioSettings.backgroundFadeOut ?? 0;
    const narrationFadeIn = audioSettings.narrationFadeIn ?? 0;
    const narrationFadeOut = audioSettings.narrationFadeOut ?? 0;
    if ((audioSettings.includeOriginal && elapsedAtSplit < originalFadeIn) ||
        (audioSettings.includeOriginal && clip.end - boundary < originalFadeOut) ||
        (audioSettings.backgroundMusic && elapsedAtSplit < backgroundFadeIn) ||
        (audioSettings.backgroundMusic && clip.end - boundary < backgroundFadeOut) ||
        (audioSettings.narration && elapsedAtSplit >= audioSettings.narrationOffset && elapsedAtSplit < audioSettings.narrationOffset + narrationFadeIn)) return null;
    const narrationStarted = elapsedAtSplit >= audioSettings.narrationOffset;
    if (audioSettings.narration && narrationStarted && narrationFadeOut > 0) {
      const narrationDuration = audioSettings.narrationDuration;
      if (!Number.isFinite(narrationDuration) || !narrationDuration || narrationDuration <= 0) return null;
      const narrationElapsed = elapsedAtSplit - audioSettings.narrationOffset;
      const availableNarrationDuration = narrationDuration - (audioSettings.narrationSourceOffset ?? 0);
      const remainingNarration = availableNarrationDuration - narrationElapsed;
      const effectiveFadeOut = Math.min(narrationFadeOut, availableNarrationDuration / 2);
      if (remainingNarration > 0 && remainingNarration < effectiveFadeOut) return null;
    }
  }
  const leftCaptions = clip.captions?.flatMap((cue) => {
    if (cue.start >= boundary || cue.end <= clip.start) return [];
    return [{ ...cue, start: Math.max(clip.start, cue.start), end: Math.min(boundary, cue.end) }];
  });
  const rightCaptions = clip.captions?.flatMap((cue) => {
    if (cue.end <= boundary || cue.start >= clip.end) return [];
    return [{ ...cue, start: Math.max(boundary, cue.start), end: Math.min(clip.end, cue.end) }];
  });
  const leftWordTimings = clip.wordTimings?.flatMap((word) => {
    if (word.end <= clip.start || word.start >= boundary) return [];
    return [{ ...word, start: Math.max(clip.start, word.start), end: Math.min(boundary, word.end) }];
  });
  const rightWordTimings = clip.wordTimings?.flatMap((word) => {
    if (word.end <= boundary || word.start >= clip.end) return [];
    return [{ ...word, start: Math.max(boundary, word.start), end: Math.min(clip.end, word.end) }];
  });
  const leftBroll = clip.brollOverlays?.flatMap((overlay) => {
    if (overlay.end <= clip.start || overlay.start >= boundary) return [];
    const end = Math.min(boundary, overlay.end);
    return [{ ...overlay, start: Math.max(clip.start, overlay.start), end, transitionOut: end < overlay.end ? 0 : overlay.transitionOut }];
  });
  const rightBroll = clip.brollOverlays?.flatMap((overlay) => {
    if (overlay.end <= boundary || overlay.start >= clip.end) return [];
    const nextStart = Math.max(boundary, overlay.start);
    return [{ ...overlay, start: nextStart, end: Math.min(clip.end, overlay.end), sourceOffset: overlay.sourceOffset + (nextStart - overlay.start), transitionIn: nextStart > overlay.start ? 0 : overlay.transitionIn }];
  });
  let leftCameraSwitches = clip.cameraSwitches;
  let rightCameraSwitches = clip.cameraSwitches;
  if (clip.cameraSwitches?.length) {
    const beforeOrAt = [...clip.cameraSwitches].filter((item) => item.at <= boundary).sort((a, b) => a.at - b.at);
    const activeAtBoundary = beforeOrAt[beforeOrAt.length - 1];
    leftCameraSwitches = clip.cameraSwitches
      .filter((item) => item.at < boundary)
      .map((item) => ({ ...item, transitionDuration: Math.min(item.transitionDuration ?? 0, Math.max(0, boundary - item.at)) }));
    const atBoundary = clip.cameraSwitches.find((item) => item.at === boundary);
    rightCameraSwitches = [
      ...(activeAtBoundary ? [{ ...(atBoundary ?? activeAtBoundary), at: boundary, transitionDuration: 0 }] : []),
      ...clip.cameraSwitches.filter((item) => item.at > boundary),
    ];
  }
  let leftCropKeyframes = clip.cropKeyframes;
  let rightCropKeyframes = clip.cropKeyframes;
  if (clip.cropKeyframes?.length) {
    const exactBoundary = clip.cropKeyframes.find((frame) => frame.at === boundary);
    const nextFrame = clip.cropKeyframes.filter((frame) => frame.at > boundary).sort((a, b) => a.at - b.at)[0];
    const previousFrame = clip.cropKeyframes.filter((frame) => frame.at < boundary).sort((a, b) => b.at - a.at)[0];
    const interpolationStart = previousFrame?.at ?? clip.start;
    if (!exactBoundary && nextFrame?.easing === "ease-in-out" && boundary > interpolationStart && boundary < nextFrame.at) return null;
    const cropAtBoundary = getCropXAtTime(clip.cropKeyframes, boundary, clip.cropX ?? 50, clip.start);
    const boundaryFrame = exactBoundary ?? { at: boundary, x: cropAtBoundary, ...(nextFrame?.easing ? { easing: nextFrame.easing } : {}) };
    leftCropKeyframes = [...clip.cropKeyframes.filter((frame) => frame.at < boundary), boundaryFrame];
    rightCropKeyframes = [boundaryFrame, ...clip.cropKeyframes.filter((frame) => frame.at > boundary)];
  }
  const suffix = Math.round(boundary * 10);
  let leftAudioSettings = audioSettings, rightAudioSettings = audioSettings;
  if (audioSettings) {
    const narrationStarted = elapsedAtSplit >= audioSettings.narrationOffset;
    const narrationElapsed = Math.max(0, elapsedAtSplit - audioSettings.narrationOffset);
    leftAudioSettings = { ...audioSettings, originalFadeOut: 0, backgroundFadeOut: 0, narrationFadeOut: 0 };
    rightAudioSettings = { ...audioSettings, originalFadeIn: 0, backgroundFadeIn: 0,
      backgroundMusicOffset: (audioSettings.backgroundMusicOffset ?? 0) + elapsedAtSplit,
      narrationOffset: narrationStarted ? 0 : audioSettings.narrationOffset - elapsedAtSplit,
      narrationSourceOffset: (audioSettings.narrationSourceOffset ?? 0) + narrationElapsed,
      narrationFadeIn: narrationStarted ? 0 : audioSettings.narrationFadeIn };
  }
  return [
    { ...clip, id: clip.id + "-a-" + suffix, title: (clip.title + " (parte 1)").slice(0, 60), end: boundary, cleanup: undefined, captions: leftCaptions, brollOverlays: leftBroll, wordTimings: leftWordTimings, cameraSwitches: leftCameraSwitches, cropKeyframes: leftCropKeyframes, audioSettings: leftAudioSettings },
    { ...clip, id: clip.id + "-b-" + suffix, title: (clip.title + " (parte 2)").slice(0, 60), start: boundary, cleanup: undefined, captions: rightCaptions, brollOverlays: rightBroll, wordTimings: rightWordTimings, cameraSwitches: rightCameraSwitches, cropKeyframes: rightCropKeyframes, audioSettings: rightAudioSettings },
  ];
}


/** Remove one caption cue without mutating the original list. */
export function removeCaptionCue(cues: CaptionCue[], index: number): CaptionCue[] {
  if (!Array.isArray(cues) || !Number.isInteger(index) || index < 0 || index >= cues.length) return cues;
  return cues.filter((_, cueIndex) => cueIndex !== index);
}


/** Copia as configurações de apresentação de um corte-fonte para outro corte, sem tocar no que é próprio de cada corte (início/fim, título, texto do gancho, tempos do trecho gancho, keyframes, B-roll, câmeras, música e legendas editadas). */
export function applyClipSettingsToClip(source: Clip, target: Clip): Clip {
  const withMode = applyVideoMode(target, videoModeFromLegacy(source));
  return {
    ...withMode,
    orientation: videoModeFromLegacy(source) === "original" ? "horizontal" : source.orientation ?? target.orientation ?? DEFAULT_CLIP_ORIENTATION, sceneLayout: source.sceneLayout, splitTopOffsetX: source.splitTopOffsetX, splitTopOffsetY: source.splitTopOffsetY, splitTopZoom: source.splitTopZoom, splitBottomOffsetX: source.splitBottomOffsetX, splitBottomOffsetY: source.splitBottomOffsetY, splitBottomZoom: source.splitBottomZoom, captionStyle: source.captionStyle ? { ...source.captionStyle } : undefined,
    hookEnabled: source.hookEnabled,
    hookSegmentEnabled: source.hookSegmentEnabled,
    videoAdjust: source.videoAdjust ? normalizeVideoAdjust(source.videoAdjust) : undefined,
  };
}

/** Aplica as configurações de apresentação do corte indicado em todos os outros cortes. Não muta os objetos originais. */
export function applyClipSettingsToAll(clips: Clip[], sourceId: string): Clip[] {
  const source = clips.find((clip) => clip.id === sourceId);
  if (!source) return clips.map((clip) => ({ ...clip }));
  return clips.map((clip) =>
    clip.id === source.id ? { ...clip } : applyClipSettingsToClip(source, clip),
  );
}

  
