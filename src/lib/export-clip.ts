import { drawEffectOverlay, effectFilterCss } from "./video-effects";
import { clampSpeed, effectiveVideoAdjust, imageFilterCss, sceneAtTime, type SceneSegment } from "./scene-adjust";
// Browser-only: render a vertical 9:16 clip with burned-in captions using canvas + MediaRecorder.
import { captionCueAt, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, videoModeFromLegacy, framedVideoRect, normalizeVideoAdjust, normalizeSceneLayout, splitHalfAdjust, type SceneLayout, normalizeHookBackground, hookBackgroundOption, type HookBackground, type VideoAdjust, isHookSegment, type CaptionCue, type HookSegment, type VideoMode, type CaptionStyle, type ClipCameraAngle, type ClipCameraSwitch, type ClipBrollOverlay, type CropKeyframe, type ClipFramingMode, type ClipOrientation, type TimedWord, DEFAULT_CLIP_FRAMING_MODE, DEFAULT_CLIP_ORIENTATION, isClipFramingMode, isClipOrientation, validateCaptionCues, validateCaptionStyle, DEFAULT_CAPTION_STYLE } from "./clips";
import { getActiveCameraAngleId, getCameraTransitionState, validateCameraAngleSources, validateCameraSwitches } from "./camera-edit";
import { getActiveBrollOverlayIds, getBrollOpacity, validateBrollOverlays, validateBrollSourceDuration, isBrollImageFile } from "./broll-edit";
import { getCropXAtTime, validateCropKeyframes } from "./crop-edit";
import { getActiveCaptionWordIndex, getCaptionPopScale } from "./caption-animation";
import { captionPresetStyle, drawCaptionLine, resolveCaptionFontFamily } from "./caption-presets";
import { getDuckedMusicVolume } from "./audio-preview";
import { loudnessGain, measureLoudness } from "./loudness"; import { activeProfanityHits, beepGainForVolume, censorIntervalsForSegments, maskCaptionCues, maskTimedWords } from "./profanity"; import { buildPlaybackSegments, playbackDuration, playbackElapsed, type ClipCleanup } from "./cleanup";

export type ExportOptions = {
  src: string;
  sourceBlob?: Blob | null | undefined;
  start: number;
  end: number;
  cropX: number; // 0..100 horizontal focus
  captionCues: CaptionCue[];
  timedWords?: TimedWord[] | undefined;
  captions: boolean;
  includeAudio: boolean;
  originalVolume?: number | undefined;
  originalFadeIn?: number | undefined;
  originalFadeOut?: number | undefined;
  backgroundMusic?: Blob | null | undefined;
  backgroundMusicOffset?: number | undefined;
  backgroundVolume?: number | undefined;
  narration?: Blob | null | undefined;
  narrationSourceOffset?: number | undefined;
  narrationVolume?: number | undefined;
  narrationStartOffset?: number | undefined;
  backgroundFadeIn?: number | undefined;
  backgroundFadeOut?: number | undefined;
  narrationFadeIn?: number | undefined;
  narrationFadeOut?: number | undefined;
  duckMusicDuringNarration?: boolean | undefined;
  normalizeVolume?: boolean | undefined; censorProfanity?: boolean | undefined; censorMode?: "beep" | "silence" | undefined; censorExcluded?: string[] | undefined;
  onWarning?: ((message: string) => void) | undefined;
  cameraAngles?: ClipCameraAngle[] | undefined;
  cameraSwitches?: ClipCameraSwitch[] | undefined;
  brollOverlays?: ClipBrollOverlay[] | undefined;
  cropKeyframes?: CropKeyframe[] | undefined;
  framingMode?: ClipFramingMode | undefined;
  orientation?: ClipOrientation | undefined;
  videoMode?: VideoMode | undefined;
  sceneLayout?: SceneLayout | undefined; splitTopOffsetX?: number | undefined; splitTopOffsetY?: number | undefined; splitTopZoom?: number | undefined; splitBottomOffsetX?: number | undefined; splitBottomOffsetY?: number | undefined; splitBottomZoom?: number | undefined;
  sceneTitle?: string | undefined;
  videoAdjust?: VideoAdjust | undefined; scenes?: SceneSegment[];
  captionStyle: CaptionStyle;
  /** Texto do gancho do clipe (regra "topo com gancho"). */
  hook?: string | undefined;
  hookBackground?: HookBackground | undefined; hookEnabled?: boolean | undefined; hookSegment?: HookSegment | null | undefined; hookEffect?: import("./clips").ImageEffect | undefined; brandText?: string | undefined; cleanup?: ClipCleanup | null | undefined;
  resolution: 720 | 1080;
  onProgress?: ((p: number) => void) | undefined;
  signal?: AbortSignal | undefined;
};



export function getSupportedExportMimes(isSupported: (mime: string) => boolean): string[] {
  const options = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return options.filter((mime) => {
    try { return isSupported(mime); } catch { return false; }
  });
}

export function createValidatedExportOutput(parts: Blob[], mime: string): { blob: Blob; ext: "mp4" | "webm" } {
  const normalizedMime = mime.split(";")[0]?.trim().toLowerCase() ?? "";
  if (normalizedMime !== "video/mp4" && normalizedMime !== "video/webm") {
    throw new Error("O navegador gerou um formato de vídeo não reconhecido. A exportação foi cancelada.");
  }
  const blob = new Blob(parts, { type: normalizedMime });
  if (blob.size === 0) {
    throw new Error("O navegador terminou a exportação sem gerar dados. Tente novamente ou use outra resolução/navegador.");
  }
  return { blob, ext: normalizedMime === "video/mp4" ? "mp4" : "webm" };
}

function createExportRecorder(stream: MediaStream, resolution: 720 | 1080): { recorder: MediaRecorder; mime: string } {
  const candidates = getSupportedExportMimes((mime) => MediaRecorder.isTypeSupported(mime));
  for (const mime of candidates) {
    try {
      const recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: resolution === 1080 ? 8_000_000 : 4_000_000,
      });
      return { recorder, mime: recorder.mimeType || mime };
    } catch {
      // Some browsers report a MIME as supported but reject it when the
      // actual stream is constructed. Try the next browser-supported format.
    }
  }
  throw new Error("Não foi possível iniciar a gravação neste navegador. Atualize o Chrome ou tente outro navegador compatível.");
}

export function createExportFileName(title: string, ext: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const safeExtension = ext === "mp4" ? "mp4" : "webm";
  return `corta-${slug || "video"}.${safeExtension}`;
}

export const MAX_BACKGROUND_AUDIO_BYTES = 25 * 1024 * 1024;

export function validateBackgroundAudio(file: Pick<Blob, "size" | "type">): void {
  if (!file || file.size <= 0 || file.size > MAX_BACKGROUND_AUDIO_BYTES || !file.type.toLowerCase().startsWith("audio/")) {
    throw new Error("Escolha um áudio válido de até 25 MB.");
  }
}

export function validateFadeDuration(duration: number): void {
  if (!Number.isFinite(duration) || duration < 0 || duration > 5) throw new Error("A duração do fade deve ficar entre 0 e 5 segundos.");
}

export function validateNarrationOffset(offset: number): void {
  if (!Number.isFinite(offset) || offset < 0 || offset > 60) throw new Error("O início da narração deve ficar entre 0 e 60 segundos.");
}
export function validateAudioTrackOffset(offset: number): void {
  if (!Number.isFinite(offset) || offset < 0 || offset > 86_400) throw new Error("A posição inicial da faixa de áudio é inválida.");
}

export function validateAudioVolume(volume: number): void {
  if (!Number.isFinite(volume) || volume < 0 || volume > 100) {
    throw new Error("O volume do áudio deve ficar entre 0 e 100%.");
  }
}

export function validateExportResolution(resolution: number): asserts resolution is 720 | 1080 {
  if (resolution !== 720 && resolution !== 1080) throw new Error("Escolha uma resolução de 720p ou 1080p.");
}

export function validateExportRange(start: number, end: number, cropX: number): void {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end - start < MIN_CLIP_SECONDS || end - start > MAX_CLIP_SECONDS) {
    throw new Error("O intervalo do corte deve ter entre 10 e 90 segundos.");
  }
  if (!Number.isFinite(cropX) || cropX < 0 || cropX > 100) {
    throw new Error("O enquadramento do vídeo é inválido.");
  }
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

function waitForMediaEvent(
  video: HTMLVideoElement | HTMLImageElement,
  event: "loadedmetadata" | "seeked" | "load",
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer = 0;
    const cleanup = () => {
      window.clearTimeout(timer);
      video.removeEventListener(event, onReady);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const onReady = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error("Não consegui abrir o vídeo para exportação."));
    };
    const onAbort = () => {
      cleanup();
      reject(new DOMException("Aborted", "AbortError"));
    };
    if (signal?.aborted) {
      onAbort();
      return;
    }
    video.addEventListener(event, onReady, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });
    timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("O navegador demorou demais para preparar o vídeo."));
    }, 20_000);
  });
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number) {
  const words = text.split(" ");
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function scheduleGainEnvelope(gain: GainNode, target: number, fadeIn: number, fadeOut: number, duration: number, startAt: number): void {
  const fadeInDuration = Math.min(fadeIn, duration / 2);
  const fadeOutDuration = Math.min(fadeOut, duration / 2);
  const fadeInEnd = startAt + fadeInDuration;
  const fadeOutStart = startAt + Math.max(fadeInDuration, duration - fadeOutDuration);
  gain.gain.cancelScheduledValues(startAt);
  gain.gain.setValueAtTime(fadeInDuration > 0 ? 0 : target, startAt);
  if (fadeInDuration > 0) gain.gain.linearRampToValueAtTime(target, fadeInEnd);
  if (fadeOutDuration > 0) {
    gain.gain.setValueAtTime(target, fadeOutStart);
    gain.gain.linearRampToValueAtTime(0, startAt + duration);
  }
}

/**
 * Mede a mistura final (voz + música + narração, com fades e ducking)
 * renderizando offline e devolve o ganho de normalização. Quando não dá
 * para medir, devolve ganho 1 com aviso em português: exporta como hoje.
 */
async function measureMixedLoudnessGain(
  opts: ExportOptions,
  segments: readonly { start: number; end: number }[],
  totalDuration: number,
): Promise<{ gain: number; warning?: string }> {
  const sourceBlob = opts.includeAudio ? opts.sourceBlob : null;
  const blobs = [sourceBlob, opts.backgroundMusic, opts.narration].filter(
    (blob): blob is Blob => Boolean(blob),
  );
  if (blobs.length === 0) {
    return {
      gain: 1,
      warning:
        "Volume normalizado: este corte não tem áudio para medir, então foi exportado sem ajuste de volume.",
    };
  }
  if (blobs.some((blob) => blob.size > 180 * 1024 * 1024) || !(totalDuration > 0)) {
    return {
      gain: 1,
      warning:
        "Volume normalizado: não foi possível medir o áudio deste corte, então ele foi exportado sem ajuste de volume.",
    };
  }
  try {
    const sampleRate = 44100;
    const offline = new OfflineAudioContext(
      2,
      Math.max(1, Math.ceil(totalDuration * sampleRate)),
      sampleRate,
    );
    const decode = async (blob: Blob) =>
      offline.decodeAudioData(await blob.arrayBuffer());
    const narrationBuffer = opts.narration ? await decode(opts.narration) : null;
    const narrationStart = opts.narrationStartOffset ?? 0;
    if (sourceBlob) {
      const buffer = await decode(sourceBlob);
      const gainNode = offline.createGain();
      scheduleGainEnvelope(
        gainNode,
        (opts.originalVolume ?? 100) / 100,
        opts.originalFadeIn ?? 0,
        opts.originalFadeOut ?? 0,
        totalDuration,
        0,
      );
      gainNode.connect(offline.destination);
      let cursor = 0;
      for (const segment of segments) {
        const duration = Math.max(0, segment.end - segment.start);
        if (duration > 0) {
          const source = offline.createBufferSource();
          source.buffer = buffer;
          source.connect(gainNode);
          source.start(cursor, segment.start, duration);
        }
        cursor += duration;
      }
    }
    if (opts.backgroundMusic) {
      const buffer = await decode(opts.backgroundMusic);
      const source = offline.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const duckGain = offline.createGain();
      const gainNode = offline.createGain();
      scheduleGainEnvelope(
        gainNode,
        (opts.backgroundVolume ?? 20) / 100,
        opts.backgroundFadeIn ?? 0,
        opts.backgroundFadeOut ?? 0,
        totalDuration,
        0,
      );
      if (opts.duckMusicDuringNarration && narrationBuffer) {
        const narrationEnd = Math.min(
          totalDuration,
          narrationStart +
            Math.max(0, narrationBuffer.duration - (opts.narrationSourceOffset ?? 0)),
        );
        if (narrationEnd > narrationStart) {
          duckGain.gain.setValueAtTime(1, 0);
          duckGain.gain.setTargetAtTime(
            getDuckedMusicVolume(1, true, true),
            narrationStart,
            0.05,
          );
          duckGain.gain.setTargetAtTime(1, narrationEnd, 0.05);
        }
      }
      source.connect(duckGain);
      duckGain.connect(gainNode);
      gainNode.connect(offline.destination);
      source.start(
        0,
        buffer.duration > 0
          ? (opts.backgroundMusicOffset ?? 0) % buffer.duration
          : 0,
      );
    }
    if (narrationBuffer) {
      const source = offline.createBufferSource();
      source.buffer = narrationBuffer;
      const gainNode = offline.createGain();
      scheduleGainEnvelope(
        gainNode,
        (opts.narrationVolume ?? 100) / 100,
        opts.narrationFadeIn ?? 0,
        opts.narrationFadeOut ?? 0,
        Math.max(0, totalDuration - narrationStart),
        narrationStart,
      );
      source.connect(gainNode);
      gainNode.connect(offline.destination);
      source.start(
        narrationStart,
        opts.narrationSourceOffset ?? 0,
        Math.max(0, totalDuration - narrationStart),
      );
    }
    const rendered = await offline.startRendering();
    const channels = Array.from(
      { length: rendered.numberOfChannels },
      (_, channel) => rendered.getChannelData(channel),
    );
    const result = loudnessGain(measureLoudness(channels));
    if (result.status !== "adjusted") {
      return {
        gain: 1,
        warning:
          "Volume normalizado: o áudio deste corte está em silêncio, então foi exportado sem ajuste de volume.",
      };
    }
    return { gain: result.gain };
  } catch {
    return {
      gain: 1,
      warning:
        "Volume normalizado: não foi possível medir o áudio deste corte, então ele foi exportado sem ajuste de volume.",
    };
  }
}

/** Passo 56: desenha o enquadramento de cena sobre o quadro base. */
function drawSceneLayout(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  width: number,
  height: number,
  opts: ExportOptions,
) {
  const layout = normalizeSceneLayout(opts.sceneLayout);
  if (layout === "padrao" || width >= height) return;
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  const cover = (dx: number, dy: number, dw: number, dh: number, focoX = 0.5, focoY = 0.5, zoomMetade = 1) => {
    const escala = Math.max(dw / vw, dh / vh) * zoomMetade;
    const sw = dw / escala;
    const sh = dh / escala;
    const sx = Math.min(Math.max(vw * focoX - sw / 2, 0), Math.max(vw - sw, 0));
    const sy = Math.max(0, Math.min(vh - sh, vh * focoY - sh / 2));
    ctx.drawImage(video, sx, sy, sw, sh, dx, dy, dw, dh);
  };
  if (layout === "dividida") {
    const metadeCima = splitHalfAdjust(opts, "top"); cover(0, 0, width, height / 2, 0.25 + metadeCima.offsetX / 100, 0.5 + metadeCima.offsetY / 100, metadeCima.zoom);
    const metadeBaixo = splitHalfAdjust(opts, "bottom"); cover(0, height / 2, width, height / 2, 0.75 + metadeBaixo.offsetX / 100, 0.5 + metadeBaixo.offsetY / 100, metadeBaixo.zoom);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, height / 2 - 3, width, 6);
    return;
  }
  if (layout === "gradiente") {
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#7c3aed");
    grad.addColorStop(0.55, "#db2777");
    grad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    const margem = width * 0.045;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(margem, height * 0.09, width - margem * 2, height * 0.82, 36);
    ctx.clip();
    cover(margem, height * 0.09, width - margem * 2, height * 0.82);
    ctx.restore();
    return;
  }
  if (layout === "zoom") {
    const duracao = Math.max(opts.end - opts.start, 0.1);
    const progresso = Math.min(Math.max((video.currentTime - opts.start) / duracao, 0), 1);
    const zoom = 1 + progresso * 0.28;
    const dw = width * zoom;
    const dh = height * zoom;
    cover((width - dw) / 2, (height - dh) / 2, dw, dh);
    return;
  }
  // titulo: faixa no topo com o título do corte
  const faixa = height * 0.16;
  ctx.fillStyle = "#111827";
  ctx.fillRect(0, 0, width, faixa);
  ctx.fillStyle = "#db2777";
  ctx.fillRect(0, faixa, width, 8);
  const titulo = (opts.sceneTitle || "").trim();
  if (titulo) {
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fonte = Math.round(width * 0.062);
    ctx.font = `800 ${fonte}px Inter, Arial, sans-serif`;
    while (ctx.measureText(titulo).width > width * 0.88 && fonte > 24) {
      fonte -= 4;
      ctx.font = `800 ${fonte}px Inter, Arial, sans-serif`;
    }
    ctx.fillText(titulo, width / 2, faixa / 2, width * 0.9);
  }
}

/** Passo 57: fundo/recorte atrás do texto do gancho; devolve a cor do texto. */
function drawHookBackground(
  ctx: CanvasRenderingContext2D,
  valor: unknown,
  x: number,
  y: number,
  w: number,
  h: number,
): string {
  const opcao = hookBackgroundOption(valor);
  const tipo = normalizeHookBackground(valor);
  if (tipo === "nenhum") return opcao.color;
  ctx.save();
  if (tipo === "gradiente") {
    const grad = ctx.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, "#7c3aed");
    grad.addColorStop(1, "#db2777");
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = opcao.background;
  }
  if (tipo === "papel-rasgado") {
    ctx.beginPath();
    const passos = 14;
    for (let i = 0; i <= passos; i++) {
      const px = x + (w * i) / passos;
      const py = y + (i % 2 === 0 ? 0 : 7);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    for (let i = passos; i >= 0; i--) {
      const px = x + (w * i) / passos;
      const py = y + h - (i % 2 === 0 ? 0 : 7);
      ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (tipo === "balao") {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 28);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(x + w * 0.42, y + h - 2);
    ctx.lineTo(x + w * 0.5, y + h + 22);
    ctx.lineTo(x + w * 0.58, y + h - 2);
    ctx.closePath();
    ctx.fill();
  } else if (tipo === "jornal") {
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "rgba(31,41,55,0.35)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  } else if (tipo === "faixa-vermelha" || tipo === "faixa-preta") {
    ctx.fillRect(x - 18, y, w + 36, h);
  } else if (tipo === "marca-texto") {
    ctx.beginPath();
    ctx.roundRect(x, y + h * 0.12, w, h * 0.76, 10);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 24);
    ctx.fill();
  }
  ctx.restore();
  return opcao.color;
}

export async function exportClip(opts: ExportOptions): Promise<{ blob: Blob; ext: string }> {
  throwIfAborted(opts.signal);
  validateExportRange(opts.start, opts.end, opts.cropX);
  const framingMode = opts.framingMode ?? DEFAULT_CLIP_FRAMING_MODE;
  if (!isClipFramingMode(framingMode)) throw new Error("O modo de enquadramento é inválido.");
  const orientation = opts.orientation ?? DEFAULT_CLIP_ORIENTATION;
  if (!isClipOrientation(orientation)) throw new Error("A orientação de exportação é inválida.");
  const blurredBackground =
    orientation === "vertical" &&
    videoModeFromLegacy({ videoMode: opts.videoMode, orientation, framingMode }) === "blurred";
  const baseVideoAdjust = normalizeVideoAdjust(opts.videoAdjust); const speed = clampSpeed(baseVideoAdjust.speed);
  validateExportResolution(opts.resolution);
  if (!validateCaptionCues(opts.captionCues, opts.start, opts.end)) throw new Error("As legendas deste corte contêm dados inválidos.");
  if (!validateCaptionStyle(opts.captionStyle ?? DEFAULT_CAPTION_STYLE)) throw new Error("O estilo das legendas é inválido.");
  if (opts.backgroundMusic) validateBackgroundAudio(opts.backgroundMusic);
  if (opts.narration) validateBackgroundAudio(opts.narration);
  const cameraAngles = opts.cameraAngles ?? [];
  const cameraSwitches = opts.cameraSwitches ?? [];
  validateCameraAngleSources(cameraAngles);
  validateCameraSwitches(cameraSwitches, cameraAngles, opts.start, opts.end);
  const brollOverlays = opts.brollOverlays ?? [];
  validateBrollOverlays(brollOverlays, opts.start, opts.end);
  if (opts.cropX !== undefined && (!Number.isFinite(opts.cropX) || opts.cropX < 0 || opts.cropX > 100)) throw new TypeError("Enquadramento base inválido.");
  const cropKeyframes = opts.cropKeyframes ?? [];
  validateCropKeyframes(cropKeyframes, opts.end, opts.start);
  const backgroundVolume = opts.backgroundVolume ?? 20;
  const originalVolume = opts.originalVolume ?? 100;
  const originalFadeIn = opts.originalFadeIn ?? 0;
  const originalFadeOut = opts.originalFadeOut ?? 0;
  const narrationVolume = opts.narrationVolume ?? 100;
  const narrationStartOffset = opts.narrationStartOffset ?? 0;
  const backgroundMusicOffset = opts.backgroundMusicOffset ?? 0;
  const narrationSourceOffset = opts.narrationSourceOffset ?? 0;
  const backgroundFadeIn = opts.backgroundFadeIn ?? 0;
  const backgroundFadeOut = opts.backgroundFadeOut ?? 0;
  const narrationFadeIn = opts.narrationFadeIn ?? 0;
  const narrationFadeOut = opts.narrationFadeOut ?? 0;
  const duckMusicDuringNarration = opts.duckMusicDuringNarration ?? false;
  const normalizeVolume = opts.normalizeVolume ?? false;
  if (typeof normalizeVolume !== "boolean") throw new Error("Invalid normalizeVolume");
  if (typeof duckMusicDuringNarration !== "boolean") throw new TypeError("A opção de redução automática da música é inválida.");
  validateFadeDuration(originalFadeIn);
  validateFadeDuration(originalFadeOut);
  validateFadeDuration(backgroundFadeIn);
  validateFadeDuration(backgroundFadeOut);
  validateFadeDuration(narrationFadeIn);
  validateFadeDuration(narrationFadeOut);
  validateAudioVolume(backgroundVolume);
  validateAudioVolume(originalVolume);
  validateAudioVolume(narrationVolume);
  validateNarrationOffset(narrationStartOffset);
  validateAudioTrackOffset(backgroundMusicOffset);
  validateAudioTrackOffset(narrationSourceOffset);
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("Seu navegador não suporta exportar vídeo. Tente no Chrome atualizado.");
  }
  if (typeof MediaRecorder === "undefined" || getSupportedExportMimes((candidate) => MediaRecorder.isTypeSupported(candidate)).length === 0) {
    throw new Error("Seu navegador não oferece um formato de vídeo compatível para exportação.");
  }

  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;
  let audioCtx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let music: HTMLAudioElement | null = null;
  let musicUrl: string | null = null;
  let narration: HTMLAudioElement | null = null;
  let narrationUrl: string | null = null;
  let narrationStarted = false;
  let originalGainNode: GainNode | null = null; let censorGainNode: GainNode | null = null;
  let musicGainNode: GainNode | null = null;
  let narrationGainNode: GainNode | null = null;
  let cameraVideos: Array<{ id: string; syncOffset: number; element: HTMLVideoElement }> = [];
  const cameraUrls: string[] = [];
  let brollVideos: Array<{ overlay: ClipBrollOverlay; element: HTMLVideoElement | HTMLImageElement }> = [];
  const brollUrls: string[] = [];
  let raf = 0;
  let sourceUrl: string | null = null;

  let cleanupPromise: Promise<void> | null = null;
  const cleanup = (): Promise<void> => {
    if (cleanupPromise) return cleanupPromise;
    cleanupPromise = (async () => {
      cancelAnimationFrame(raf);
      video.pause();
      music?.pause();
      if (music) { music.removeAttribute("src"); music.load(); }
      if (musicUrl) URL.revokeObjectURL(musicUrl);
      narration?.pause();
      if (narration) { narration.removeAttribute("src"); narration.load(); }
      if (narrationUrl) URL.revokeObjectURL(narrationUrl);
      cameraVideos.forEach(({ element }) => { element.pause(); element.removeAttribute("src"); element.load(); });
      cameraUrls.forEach((url) => URL.revokeObjectURL(url));
      brollVideos.forEach(({ element }) => {
      if (element instanceof HTMLVideoElement) element.pause();
      element.removeAttribute("src");
      if (element instanceof HTMLVideoElement) element.load();
    });
      brollUrls.forEach((url) => URL.revokeObjectURL(url));
      if (stream) stream.getTracks().forEach((track) => track.stop());
      if (audioCtx && audioCtx.state !== "closed") await audioCtx.close().catch(() => undefined);
      video.removeAttribute("src");
      video.load();
      if (sourceUrl) URL.revokeObjectURL(sourceUrl);
    })();
    return cleanupPromise;
  };

  try {
    sourceUrl = opts.sourceBlob ? URL.createObjectURL(opts.sourceBlob) : null;
    const loadSource = async (url: string) => {
      const metadata = waitForMediaEvent(video, "loadedmetadata", opts.signal);
      video.src = url;
      video.load();
      await metadata;
    };
    if (sourceUrl) {
      try {
        await loadSource(sourceUrl);
      } catch (error) {
        throwIfAborted(opts.signal);
        // The preview URL may already be playable even when a second object URL
        // for the same File is rejected by a browser/media decoder.
        video.pause();
        video.removeAttribute("src");
        video.load();
        await loadSource(opts.src);
      }
    } else {
      await loadSource(opts.src);
    }
    throwIfAborted(opts.signal);
    if (!Number.isFinite(video.duration) || opts.end > video.duration + 0.25 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error("O vídeo não possui duração ou dimensões válidas para este corte.");
    }

    const hookSegment = opts.hookSegment && isHookSegment(opts.hookSegment, opts.start, opts.end) ? opts.hookSegment : null; const hookDuration = hookSegment ? hookSegment.end - hookSegment.start : 0; const segments = buildPlaybackSegments({ start: opts.start, end: opts.end, hookSegment: hookSegment ?? undefined, cleanup: opts.cleanup ?? undefined }); const totalDuration = playbackDuration(segments) / speed; const censorHits = opts.censorProfanity ? activeProfanityHits(opts.timedWords ?? [], opts.censorExcluded) : []; const censorIntervals = censorIntervalsForSegments(censorHits, segments); const exportCaptionCues = opts.censorProfanity ? maskCaptionCues(opts.captionCues, censorHits) : opts.captionCues; const exportTimedWords = opts.censorProfanity && opts.timedWords ? maskTimedWords(opts.timedWords, opts.censorExcluded) : opts.timedWords; let segmentIndex = 0; let transitioning = false; if (Math.abs(video.currentTime - (segments[0]?.start ?? opts.start)) > 0.01) {
      const seeked = waitForMediaEvent(video, "seeked", opts.signal);
      video.currentTime = (segments[0]?.start ?? opts.start);
      await seeked;
    }
    throwIfAborted(opts.signal);

    cameraVideos = [];
    for (const angle of cameraAngles) {
      throwIfAborted(opts.signal);
      const element = document.createElement("video");
      element.preload = "auto";
      element.playsInline = true;
      element.muted = true;
      const url = URL.createObjectURL(angle.file);
      cameraUrls.push(url);
      const metadata = waitForMediaEvent(element, "loadedmetadata", opts.signal);
      element.src = url;
      element.load();
      await metadata;
      if (!Number.isFinite(element.duration) || element.duration <= 0 || element.videoWidth <= 0 || element.videoHeight <= 0) {
        throw new Error(`O arquivo da ${angle.name} não possui vídeo válido.`);
      }
      const requestedStart = opts.start + angle.syncOffset;
      const seekTarget = Math.max(0, Math.min(Math.max(0, element.duration - 0.05), requestedStart));
      if (Math.abs(element.currentTime - seekTarget) > 0.01) {
        const seeked = waitForMediaEvent(element, "seeked", opts.signal);
        element.currentTime = seekTarget;
        await seeked;
      }
      cameraVideos.push({ id: angle.id, syncOffset: angle.syncOffset, element });
    }

    brollVideos = [];
    for (const overlay of brollOverlays) {
      throwIfAborted(opts.signal);
      const url = URL.createObjectURL(overlay.file);
      brollUrls.push(url);
      if (isBrollImageFile(overlay.file)) {
        const element = document.createElement("img");
        const loaded = waitForMediaEvent(element, "load", opts.signal);
        element.src = url;
        await loaded;
        if (element.naturalWidth <= 0 || element.naturalHeight <= 0) {
          throw new Error("O arquivo de B-roll " + overlay.name + " não possui imagem válida.");
        }
        brollVideos.push({ overlay, element });
        continue;
      }
      const element = document.createElement("video");
      element.preload = "auto";
      element.playsInline = true;
      element.muted = true;
      const metadata = waitForMediaEvent(element, "loadedmetadata", opts.signal);
      element.src = url;
      element.load();
      await metadata;
      if (!Number.isFinite(element.duration) || element.duration <= 0 || element.videoWidth <= 0 || element.videoHeight <= 0) {
        throw new Error("O arquivo de B-roll " + overlay.name + " não possui vídeo válido.");
      }
      validateBrollSourceDuration(overlay, element.duration);
      const target = Math.max(0, Math.min(Math.max(0, element.duration - 0.05), overlay.sourceOffset));
      if (Math.abs(element.currentTime - target) > 0.01) {
        const seeked = waitForMediaEvent(element, "seeked", opts.signal);
        element.currentTime = target;
        await seeked;
      }
      brollVideos.push({ overlay, element });
    }

    const canvas = document.createElement("canvas");
    const W = opts.resolution;
    const H = Math.round(W * (orientation === "vertical" ? 16 / 9 : orientation === "square" ? 1 : 9 / 16));
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar o quadro de exportação.");

    let normalizationGainValue = 1;
    if (normalizeVolume) {
      const measured = await measureMixedLoudnessGain(opts, segments, totalDuration);
      normalizationGainValue = measured.gain;
      if (measured.warning) opts.onWarning?.(measured.warning);
    }
    audioCtx = new AudioContext();
    const audioDestination = audioCtx.createMediaStreamDestination();
    const masterGainNode = audioCtx.createGain();
    masterGainNode.gain.value = normalizationGainValue;
    masterGainNode.connect(audioDestination);
    if (opts.includeAudio) {
      const source = audioCtx.createMediaElementSource(video);
      originalGainNode = audioCtx.createGain();
      originalGainNode.gain.value = originalVolume / 100;
      censorGainNode = audioCtx.createGain(); censorGainNode.gain.value = 1; source.connect(originalGainNode).connect(censorGainNode).connect(masterGainNode);
    }
    if (opts.backgroundMusic) {
      musicUrl = URL.createObjectURL(opts.backgroundMusic);
      music = document.createElement("audio");
      music.src = musicUrl;
      music.loop = true;
      music.preload = "auto";
      const musicSource = audioCtx.createMediaElementSource(music);
      musicGainNode = audioCtx.createGain();
      musicGainNode.gain.value = backgroundVolume / 100;
      musicSource.connect(musicGainNode).connect(masterGainNode);
      await new Promise<void>((resolve, reject) => {
        if (music!.readyState >= HTMLMediaElement.HAVE_METADATA) { resolve(); return; }
        const cleanupListeners = () => {
          music!.removeEventListener("canplay", onReady);
          music!.removeEventListener("error", onError);
          opts.signal?.removeEventListener("abort", onAbort);
        };
        const onReady = () => { cleanupListeners(); resolve(); };
        const onError = () => { cleanupListeners(); reject(new Error("Não foi possível carregar a música de fundo.")); };
        const onAbort = () => { cleanupListeners(); reject(new DOMException("Aborted", "AbortError")); };
        music!.addEventListener("canplay", onReady, { once: true });
        music!.addEventListener("error", onError, { once: true });
        opts.signal?.addEventListener("abort", onAbort, { once: true });
        music!.load();
      });
      if (Number.isFinite(music.duration) && music.duration > 0) music.currentTime = backgroundMusicOffset % music.duration;
    }
    if (opts.narration) {
      narrationUrl = URL.createObjectURL(opts.narration);
      narration = document.createElement("audio");
      narration.src = narrationUrl;
      narration.loop = false;
      narration.preload = "auto";
      const narrationSource = audioCtx.createMediaElementSource(narration);
      narrationGainNode = audioCtx.createGain();
      narrationGainNode.gain.value = narrationVolume / 100;
      narrationSource.connect(narrationGainNode).connect(masterGainNode);
      await new Promise<void>((resolve, reject) => {
        if (narration!.readyState >= HTMLMediaElement.HAVE_METADATA) { resolve(); return; }
        const cleanupListeners = () => {
          narration!.removeEventListener("canplay", onReady);
          narration!.removeEventListener("error", onError);
          opts.signal?.removeEventListener("abort", onAbort);
        };
        const onReady = () => { cleanupListeners(); resolve(); };
        const onError = () => { cleanupListeners(); reject(new Error("Não foi possível carregar a narração.")); };
        const onAbort = () => { cleanupListeners(); reject(new DOMException("Aborted", "AbortError")); };
        narration!.addEventListener("canplay", onReady, { once: true });
        narration!.addEventListener("error", onError, { once: true });
        opts.signal?.addEventListener("abort", onAbort, { once: true });
        narration!.load();
      });
      if (Number.isFinite(narration.duration) && narration.duration > narrationSourceOffset) narration.currentTime = narrationSourceOffset;
    }
    stream = new MediaStream([
      ...canvas.captureStream(30).getVideoTracks(),
      ...((opts.includeAudio || music || narration) ? audioDestination.stream.getAudioTracks() : []),
    ]);
    const createdRecorder = createExportRecorder(stream, opts.resolution);
    recorder = createdRecorder.recorder;
    const outputMime = createdRecorder.mime;
    // Passo 7: carrega a fonte real da legenda antes do primeiro quadro (timeout de ~3s; se falhar, segue com a fonte genérica).
    const captionStyle = opts.captionStyle ?? DEFAULT_CAPTION_STYLE;
    const captionPreset = captionPresetStyle(captionStyle.preset ?? "classica");
    const captionFontFamily =
        captionStyle.fontFamily === "sans-serif"
      ? captionPreset.fontFamily
      : resolveCaptionFontFamily(captionStyle.fontFamily) || captionPreset.fontFamily;
    if (opts.captions) {
      try {
        await Promise.race([
          document.fonts.load(
            `${captionPreset.fontWeight} ${captionStyle.fontSize}px "${captionFontFamily}"`,
        ),
          new Promise((resolve) => window.setTimeout(resolve, 3000)),
      ]);
      } catch {
        // Fonte indisponível: o canvas usa a fonte genérica de fallback.
      }
    }

    const draw = () => { const videoAdjust = effectiveVideoAdjust(baseVideoAdjust, opts.scenes ? sceneAtTime(opts.scenes, video.currentTime) : undefined);
      if (videoAdjust.effect === "zoom-impacto") videoAdjust.zoom *= 1 + 0.1 * Math.min(1, Math.max(0, video.currentTime - opts.start) / 0.6); const cropX = getCropXAtTime(cropKeyframes, video.currentTime, opts.cropX ?? 50, opts.start);
      const activeId = getActiveCameraAngleId(cameraSwitches, video.currentTime);
      const transition = getCameraTransitionState(cameraSwitches, video.currentTime);
      const resolveCamera = (id: string | null) => {
        const camera = id ? cameraVideos.find((item) => item.id === id) : undefined;
        if (!camera) return video;
        const target = video.currentTime + camera.syncOffset;
        if (target < 0 || target >= camera.element.duration) { camera.element.pause(); return video; }
        if (Math.abs(camera.element.currentTime - target) > 0.35) camera.element.currentTime = target;
        if (!video.paused && camera.element.paused) void camera.element.play().catch(() => undefined);
        if (video.paused) camera.element.pause();
        return camera.element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? camera.element : video;
      };
      const drawCameraFrame = (frame: HTMLVideoElement, alpha = 1) => {
        const vw = frame.videoWidth || video.videoWidth;
        const vh = frame.videoHeight || video.videoHeight;
        const rect = framedVideoRect({ canvasWidth: W, canvasHeight: H, sourceWidth: vw, sourceHeight: vh, mode: blurredBackground ? "blurred" : framingMode === "full" ? "original" : "cropped", cropX, adjust: videoAdjust });
      const dw = rect.width;
      const dh = rect.height;
      const dx = rect.x;
      const dy = rect.y;
        ctx.globalAlpha = alpha;
        ctx.drawImage(frame, dx, dy, dw, dh);
        ctx.globalAlpha = 1;
      };
      ctx.fillStyle = blurredBackground && videoAdjust.backgroundColor ? videoAdjust.backgroundColor : framingMode === "full" ? "#120a1f" : "#000";
      ctx.fillRect(0, 0, W, H);
      if (blurredBackground && !videoAdjust.backgroundColor && video.readyState >= 2) {
        const vw = video.videoWidth || 16;
        const vh = video.videoHeight || 9;
        const coverScale = Math.max(W / vw, H / vh) * 1.18;
        const bw = vw * coverScale;
        const bh = vh * coverScale;
        const bx = (W - bw) / 2;
        const by = (H - bh) / 2;
        const blurPx = Math.round(videoAdjust.blurStrength * (W / 1080));
        let blurredDrawn = false;
        try {
          ctx.filter = "blur(" + videoAdjust.blurStrength + "px) brightness(" + ((100 - videoAdjust.backgroundDarken) * videoAdjust.brightness) / 100 + "%) contrast(" + videoAdjust.contrast + "%) saturate(" + videoAdjust.saturation + "%)";
          if (typeof ctx.filter === "string" && ctx.filter.includes("blur")) {
            ctx.drawImage(video, bx, by, bw, bh);
            blurredDrawn = true;
          }
        } catch {
          blurredDrawn = false;
        }
        try {
          ctx.filter = imageFilterCss(videoAdjust);
        } catch {
          // ctx.filter sem suporte: nada a resetar
        }
        if (!blurredDrawn) {
          ctx.drawImage(video, bx, by, bw, bh);
          ctx.fillStyle = "rgba(0, 0, 0, " + videoAdjust.backgroundDarken / 100 + ")";
          ctx.fillRect(0, 0, W, H);
        }
      }
      if (transition) {
        drawCameraFrame(resolveCamera(transition.fromId));
        drawCameraFrame(resolveCamera(transition.toId), transition.progress);
      } else {
        drawCameraFrame(resolveCamera(activeId));
        cameraVideos.forEach((camera) => { if (camera.id !== activeId) camera.element.pause(); });
      }
      drawSceneLayout(ctx, video, W, H, opts);
    const activeBrollIds = new Set(getActiveBrollOverlayIds(brollOverlays, video.currentTime));
      brollVideos.forEach(({ overlay, element }) => {
        if (!activeBrollIds.has(overlay.id) && element instanceof HTMLVideoElement) element.pause();
      });
      const activeBroll = brollVideos
        .filter((item) => activeBrollIds.has(item.overlay.id))
        .sort((a, b) => Number(a.overlay.layout === "pip") - Number(b.overlay.layout === "pip") || a.overlay.start - b.overlay.start);
      const pipCount = activeBroll.filter((item) => item.overlay.layout === "pip").length;
      const maxPipHeight = H * (pipCount >= 3 ? 0.28 : 0.38);
      let pipIndex = 0;
      for (const { overlay, element } of activeBroll) {
        const isImage = element instanceof HTMLImageElement;
        if (!isImage) {
          const target = overlay.sourceOffset + (video.currentTime - overlay.start);
          if (target < 0 || target >= element.duration) { element.pause(); continue; }
          if (Math.abs(element.currentTime - target) > 0.35) element.currentTime = target;
          if (!video.paused && element.paused) void element.play().catch(() => undefined);
          if (element.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) continue;
        }
        const mediaWidth = isImage ? element.naturalWidth : element.videoWidth;
        const mediaHeight = isImage ? element.naturalHeight : element.videoHeight;
        ctx.save();
        ctx.globalAlpha = getBrollOpacity(overlay, video.currentTime);
        if (overlay.layout === "full") {
          const bw = mediaWidth;
          const bh = mediaHeight;
          const bScale = Math.max(W / bw, H / bh);
          const bWidth = bw * bScale;
          const bHeight = bh * bScale;
          const bX = -(bWidth - W) * (cropX / 100);
          const bY = -(bHeight - H) / 2;
          ctx.drawImage(element, bX, bY, bWidth, bHeight);
        } else {
          let boxW = W * (overlay.scale / 100);
          let boxH = boxW * (mediaHeight / mediaWidth);
          if (boxH > maxPipHeight) { boxH = maxPipHeight; boxW = boxH * (mediaWidth / mediaHeight); }
          const margin = W * 0.035;
          const boxX = W - boxW - margin;
          const boxY = H - boxH - margin - pipIndex * (boxH + margin);
          pipIndex += 1;
          ctx.shadowColor = "rgba(0,0,0,0.4)";
          ctx.shadowBlur = 16;
          ctx.strokeStyle = "#fff";
          ctx.lineWidth = Math.max(3, W * 0.004);
          ctx.strokeRect(boxX, boxY, boxW, boxH);
          ctx.drawImage(element, boxX, boxY, boxW, boxH);
        }
        ctx.restore();
      }
      if (opts.hookEnabled !== false && opts.hook?.trim() && playbackElapsed(segments, segmentIndex, video.currentTime) < 3) { ctx.save(); const hookText = opts.hook.trim(); const hookFontSize = Math.round(W * 0.066); ctx.font = `800 ${hookFontSize}px "${captionFontFamily}", Arial, sans-serif`; ctx.textAlign = "center"; ctx.textBaseline = "top"; const hookWords = hookText.split(/\s+/); const hookLines: string[] = []; let hookLine = ""; for (const hookWord of hookWords) { const candidate = hookLine ? hookLine + " " + hookWord : hookWord; if (hookLine && ctx.measureText(candidate).width > W * 0.82) { hookLines.push(hookLine); hookLine = hookWord; } else { hookLine = candidate; } } if (hookLine) hookLines.push(hookLine); const hookLineHeight = hookFontSize * 1.25; const hookPadX = hookFontSize * 0.6; const hookPadY = hookFontSize * 0.35; const hookWidth = Math.min(W * 0.9, Math.max(...hookLines.map((line) => ctx.measureText(line).width)) + hookPadX * 2); const hookHeight = hookLines.length * hookLineHeight + hookPadY * 2; const hookX = (W - hookWidth) / 2; const hookY = H * 0.05; ctx.fillStyle = drawHookBackground(ctx, opts.hookBackground, hookX, hookY, hookWidth, hookHeight); const semFundo = hookBackgroundOption(opts.hookBackground).background === "transparent"; if (semFundo) { ctx.shadowColor = "rgba(0,0,0,0.85)"; ctx.shadowBlur = hookFontSize * 0.18; ctx.shadowOffsetY = hookFontSize * 0.04; ctx.strokeStyle = "rgba(0,0,0,0.65)"; ctx.lineWidth = Math.max(2, hookFontSize * 0.06); } hookLines.forEach((line, index) => { const hookLineY = hookY + hookPadY + index * hookLineHeight; if (semFundo) ctx.strokeText(line, W / 2, hookLineY); ctx.fillText(line, W / 2, hookLineY); }); ctx.restore(); } if (opts.captions) {
        const text = captionCueAt(exportCaptionCues, video.currentTime);
        if (text) {
          const scaleFactor = W / 1080;
          const style = opts.captionStyle ?? DEFAULT_CAPTION_STYLE;
          const activeCue = (exportCaptionCues ?? []).find((cue) => video.currentTime >= cue.start && video.currentTime < cue.end);
          const timedWords = activeCue ? (exportTimedWords ?? []).filter((word) => word.start >= activeCue.start && word.end <= activeCue.end) : [];
          const wordsMatch = !!activeCue && timedWords.map((word) => word.word).join(" ").trim().replace(/\s+/g, " ").toLowerCase() === activeCue.text.trim().replace(/\s+/g, " ").toLowerCase();
          const popScale = style.animation === "pop" && activeCue ? getCaptionPopScale(activeCue.start, video.currentTime) : 1;
          const fontSize = style.fontSize * scaleFactor * popScale;
          ctx.font = `${captionPreset.fontWeight} ${fontSize}px "${captionFontFamily}", ${captionFontFamily === "Playfair Display"? "Georgia, serif": "Arial, sans-serif"}`;
          // Passo 8: aplica a caixa alta antes de medir/quebrar o texto, para a largura medida ser a desenhada.
          const displayText = style.uppercase ? text.toUpperCase() : text;
          // Passo 8 (regra "topo com gancho"): com gancho, a legenda do topo (~22%) desce para ~32% da altura.
          const hasHook = opts.hookEnabled !== false && (opts.hook ?? "").trim().length > 0;
          const positionY = hasHook && style.positionY < 30 ? 32 : style.positionY;
          if (style.animation === "word-highlight" && wordsMatch && timedWords.length > 0) {
            const displayWords = timedWords.map((word) => ({...word, word: style.uppercase ? word.word.toUpperCase() : word.word}));
            const maxWidth = W - 150 * scaleFactor;
            const spaceWidth = ctx.measureText(" ").width;
            const wordLines: TimedWord[][] = [];
            let currentLine: TimedWord[] = [];
            let currentWidth = 0;
            for (const word of displayWords) {
              const wordWidth = ctx.measureText(word.word).width + (currentLine.length ? spaceWidth : 0);
              if (currentLine.length && currentWidth + wordWidth > maxWidth) {
                wordLines.push(currentLine);
                currentLine = [];
                currentWidth = 0;
              }
              currentWidth += ctx.measureText(word.word).width + (currentLine.length ? spaceWidth : 0);
              currentLine.push(word);
            }
            if (currentLine.length) wordLines.push(currentLine);
            const lineHeight = fontSize * 1.16;
            const firstY = H * (positionY / 100) - ((wordLines.length - 1) * lineHeight) / 2;
            wordLines.forEach((line, lineIndex) => {
              const y = firstY + lineIndex * lineHeight;
              const activeWordIndex = getActiveCaptionWordIndex(line, video.currentTime);
              drawEffectOverlay(ctx, canvas.width, canvas.height, opts.videoAdjust?.effect, playbackElapsed(segments, segmentIndex, video.currentTime));
              if (segments[segmentIndex]?.kind === "hook" && opts.hookEffect && opts.hookEffect !== "none") { ctx.save(); ctx.filter = effectFilterCss(opts.hookEffect) || "none"; ctx.drawImage(canvas, 0, 0); ctx.restore(); drawEffectOverlay(ctx, canvas.width, canvas.height, opts.hookEffect, playbackElapsed(segments, segmentIndex, video.currentTime)); }
              if (opts.brandText) { ctx.save(); ctx.font = "600 " + Math.round(canvas.width * 0.038) + "px sans-serif"; ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 8; ctx.fillText(opts.brandText, canvas.width * 0.05, canvas.height * 0.96); ctx.restore(); }
              drawCaptionLine(ctx, line.map((word) => word.word).join(" "), W / 2, y, style, { fontSize, highlightWordIndex: activeWordIndex >= 0 ? activeWordIndex : null });
            });
          } else {
                        const lines = wrap(ctx, displayText, W - 150 * scaleFactor);
          const lineHeight = fontSize * 1.16;
          const firstY = H * (positionY / 100) - ((lines.length - 1) * lineHeight) / 2;
          lines.forEach((line, index) => {
            drawCaptionLine(ctx, line, W / 2, firstY + index * lineHeight, style, { fontSize });
          });
          }
        }
      }
    };

    return await new Promise((resolve, reject) => {
      const parts: Blob[] = [];
      let stopped = false;
      let stopError: Error | null = null;
      const finish = (error?: Error) => {
        if (stopped) return;
        stopped = true;
        opts.signal?.removeEventListener("abort", onAbort);
        stopError = error ?? null;
        cancelAnimationFrame(raf);
        video.pause();
        if (recorder?.state === "recording") {
          try {
            recorder.stop();
          } catch (stopFailure) {
            void cleanup().then(() => reject(stopFailure));
          }
        } else {
          void cleanup().then(() => reject(error ?? new Error("A gravação foi interrompida antes de iniciar.")));
        }
      };
      const onAbort = () => finish(new DOMException("Aborted", "AbortError"));
      recorder!.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      recorder!.onerror = () => finish(new Error("O navegador encontrou um erro durante a exportação."));
      recorder!.onstop = () => {
        void cleanup().then(() => {
          if (stopError) {
            reject(stopError);
            return;
          }
          try {
            resolve(createValidatedExportOutput(parts, outputMime));
          } catch (error) {
            reject(error);
          }
        });
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        throwIfAborted(opts.signal);
        draw();
        recorder!.start(250);
        void audioCtx!.resume().then(() => {
          throwIfAborted(opts.signal);
          const audioStart = audioCtx!.currentTime;
          if (originalGainNode) scheduleGainEnvelope(originalGainNode, originalVolume / 100, originalFadeIn, originalFadeOut, totalDuration, audioStart); if (censorGainNode && audioCtx && masterGainNode) { for (const interval of censorIntervals) { const censorStart = audioStart + interval.start; const censorEnd = audioStart + interval.end; censorGainNode.gain.setValueAtTime(1, Math.max(audioStart, censorStart - 0.01)); censorGainNode.gain.linearRampToValueAtTime(0, censorStart); censorGainNode.gain.setValueAtTime(0, censorEnd); censorGainNode.gain.linearRampToValueAtTime(1, censorEnd + 0.01); if ((opts.censorMode ?? "beep") === "beep") { const beep = audioCtx.createOscillator(); const beepGain = audioCtx.createGain(); beep.type = "sine"; beep.frequency.value = 1000; const beepLevel = beepGainForVolume(originalVolume); beepGain.gain.setValueAtTime(0, censorStart); beepGain.gain.linearRampToValueAtTime(beepLevel, censorStart + 0.01); beepGain.gain.setValueAtTime(beepLevel, Math.max(censorStart + 0.01, censorEnd - 0.01)); beepGain.gain.linearRampToValueAtTime(0, censorEnd); beep.connect(beepGain).connect(masterGainNode); beep.start(censorStart); beep.stop(censorEnd + 0.02); } } }
          if (musicGainNode) scheduleGainEnvelope(musicGainNode, backgroundVolume / 100, backgroundFadeIn, backgroundFadeOut, totalDuration, audioStart);
          const videoPlayback = video.play();
          const musicPlayback = music ? music.play() : Promise.resolve();
          return Promise.all([videoPlayback, musicPlayback]);
        }).then(() => {
          const loop = () => {
            if (stopped) return;
            draw();
            const current = video.currentTime;
            if (music) music.volume = getDuckedMusicVolume(1, duckMusicDuringNarration, !!narration && narrationStarted && !narration.ended && !narration.paused);
            if (segments[segmentIndex]?.kind === "main" && narration && !narrationStarted && narrationSourceOffset < narration.duration && playbackElapsed(segments, segmentIndex, current) - hookDuration >= narrationStartOffset) {
              narrationStarted = true;
              if (music) music.volume = getDuckedMusicVolume(1, duckMusicDuringNarration, true);
              if (narrationGainNode && narration) {
                const narrationDuration = Math.max(0.1, (narration.duration || opts.end - opts.start) - narrationSourceOffset);
                scheduleGainEnvelope(narrationGainNode, narrationVolume / 100, narrationFadeIn, narrationFadeOut, narrationDuration, audioCtx!.currentTime);
              }
              void narration.play().catch(() => finish(new Error("Não foi possível iniciar a narração.")));
            }
            opts.onProgress?.(Math.min(1, Math.max(0, playbackElapsed(segments, segmentIndex, current) / totalDuration)));
            const segment = segments[segmentIndex]; if (!transitioning && segment && (current >= segment.end || video.ended)) { if (segmentIndex >= segments.length - 1) { finish(); return; } transitioning = true; video.pause(); const nextSegment = segments[segmentIndex + 1]; const onSeeked = () => { video.removeEventListener("seeked", onSeeked); segmentIndex += 1; transitioning = false; draw(); video.playbackRate = speed; void video.play().catch(() => finish(new Error("Não foi possível retomar o corte após a emenda."))); }; video.addEventListener("seeked", onSeeked); video.currentTime = (nextSegment?.start ?? opts.end); video.playbackRate = speed; } else if (segmentIndex >= segments.length) {
              finish();
              return;
            }
            raf = requestAnimationFrame(loop);
          };
          raf = requestAnimationFrame(loop);
        }).catch((error: unknown) => {
          finish(error instanceof Error ? error : new Error("Não foi possível iniciar a exportação."));
        });
      } catch (error) {
        finish(error instanceof Error ? error : new Error("Não foi possível iniciar a exportação."));
      }
    });
  } catch (error) {
    await cleanup();
    throw error;
  }
}
