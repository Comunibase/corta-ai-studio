// Prévia e exportação do compilado: dois players alternados (A/B) desenhados
// num canvas, na mesma sessão em tempo real — mesma técnica do trecho gancho
// e da limpeza de silêncio no export de um corte. O áudio dos dois players
// passa por ganhos individuais (normalização + crossfade nas transições) e
// vai para o gravador, então vídeo e áudio ficam sincronizados.

import {
  buildTimeline,
  captionAt,
  fitRect,
  formatDimensions,
  normalizationGain,
  rmsFromSamples,
  totalDuration,
  transitionFrame,
  type CompilationProject,
  type CompilationSegment,
  type TimelineEntry,
  type TransitionFrame,
  type TransitionLayer,
} from "./compilation";
import {
  createExportFileName,
  createValidatedExportOutput,
  getSupportedExportMimes,
} from "./export-clip";

export interface CompilationSourceFile {
  id: string;
  blob: Blob;
}

function drawVideoLayer(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  layer: TransitionLayer,
  width: number,
  height: number,
): void {
  if (layer.alpha <= 0 || video.readyState < 2 || video.videoWidth === 0) return;
  ctx.save();
  ctx.globalAlpha = layer.alpha;
  ctx.translate(width / 2 + layer.offsetX, height / 2);
  ctx.scale(layer.scale, layer.scale);
  ctx.translate(-width / 2, -height / 2);
  // Fundo desfocado preenchendo o quadro quando o trecho não preenche.
  const cover = fitRect(video.videoWidth, video.videoHeight, width, height, "cover");
  ctx.save();
  try {
    ctx.filter = "blur(28px) brightness(0.65)";
  } catch {
    // Navegador sem filter no canvas: fundo fica nítido, mas preenche igual.
  }
  ctx.drawImage(video, cover.x - 40, cover.y - 40, cover.width + 80, cover.height + 80);
  ctx.restore();
  const contain = fitRect(video.videoWidth, video.videoHeight, width, height, "contain");
  ctx.drawImage(video, contain.x, contain.y, contain.width, contain.height);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  width: number,
  height: number,
): void {
  const fontSize = Math.round(width * 0.045);
  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  const lines = wrapText(ctx, text, width * 0.88);
  const lineHeight = fontSize * 1.25;
  lines.forEach((line, index) => {
    const y = height * 0.94 - (lines.length - 1 - index) * lineHeight;
    ctx.lineWidth = Math.max(4, fontSize / 6);
    ctx.strokeStyle = "rgba(0,0,0,0.85)";
    ctx.strokeText(line, width / 2, y);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line, width / 2, y);
  });
  ctx.restore();
}

function drawHook(ctx: CanvasRenderingContext2D, text: string, width: number, alpha: number): void {
  if (!text.trim() || alpha <= 0) return;
  const fontSize = Math.round(width * 0.052);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `800 ${fontSize}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const lines = wrapText(ctx, text.trim(), width * 0.84);
  const lineHeight = fontSize * 1.2;
  const boxHeight = lines.length * lineHeight + fontSize * 0.7;
  const boxWidth = width * 0.92;
  const x = (width - boxWidth) / 2;
  const y = width * 0.05;
  ctx.fillStyle = "rgba(88,28,135,0.88)";
  ctx.beginPath();
  ctx.roundRect(x, y, boxWidth, boxHeight, fontSize * 0.4);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  lines.forEach((line, index) => {
    ctx.fillText(line, width / 2, y + fontSize * 0.35 + index * lineHeight);
  });
  ctx.restore();
}

export interface CompilationFrameOptions {
  width: number;
  height: number;
  outgoing: HTMLVideoElement | null;
  incoming: HTMLVideoElement | null;
  frame: TransitionFrame;
  caption: string | null;
  hookText: string;
  hookAlpha: number;
}

/** Desenha um quadro do compilado (usado igual na prévia e no export). */
export function drawCompilationFrame(
  ctx: CanvasRenderingContext2D,
  options: CompilationFrameOptions,
): void {
  const { width, height } = options;
  ctx.save();
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, width, height);
  if (options.outgoing)
    drawVideoLayer(ctx, options.outgoing, options.frame.outgoing, width, height);
  if (options.incoming)
    drawVideoLayer(ctx, options.incoming, options.frame.incoming, width, height);
  ctx.restore();
  if (options.caption) drawCaption(ctx, options.caption, width, height);
  drawHook(ctx, options.hookText, width, options.hookAlpha);
}

interface PlayerSlot {
  video: HTMLVideoElement;
  gain: GainNode | null;
  sourceId: string | null;
}

export interface CompilationPlayerOptions {
  canvas: HTMLCanvasElement;
  project: CompilationProject;
  sources: CompilationSourceFile[];
  /** true = som nos alto-falantes (prévia); false = só para o gravador. */
  audible: boolean;
  onProgress?: (elapsed: number, total: number) => void;
  onEnded?: () => void;
  onError?: (message: string) => void;
}

export interface CompilationPlayer {
  play: () => Promise<void>;
  pause: () => void;
  dispose: () => void;
  audioStream: () => MediaStream | null;
  readonly total: number;
}

function waitForEvent(target: HTMLVideoElement, event: string, timeoutMs: number): Promise<void> {
  return new Promise((resolve) => {
    const timer = window.setTimeout(done, timeoutMs);
    function done(): void {
      window.clearTimeout(timer);
      target.removeEventListener(event, done);
      resolve();
    }
    target.addEventListener(event, done);
  });
}

/**
 * Player da sequência: alterna dois elementos de vídeo, pré-carrega o
 * próximo trecho e sobrepõe os dois durante a transição. Serve para a
 * prévia (audível) e para o export (canvas + áudio para o gravador).
 */
export function createCompilationPlayer(options: CompilationPlayerOptions): CompilationPlayer {
  const { canvas, project } = options;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas não suportado neste navegador.");
  const timeline = buildTimeline(project.segments, project.transitionDuration);
  const total = totalDuration(project.segments, project.transitionDuration);
  const urls = new Map<string, string>();
  for (const source of options.sources) urls.set(source.id, URL.createObjectURL(source.blob));

  const makeSlot = (): PlayerSlot => {
    const video = document.createElement("video");
    video.playsInline = true;
    video.preload = "auto";
    video.muted = false;
    return { video, gain: null, sourceId: null };
  };
  const slots: [PlayerSlot, PlayerSlot] = [makeSlot(), makeSlot()];
  let audioCtx: AudioContext | null = null;
  let streamDest: MediaStreamAudioDestinationNode | null = null;
  let currentIndex = 0;
  let activeSlot = 0;
  let transitioning = false;
  let playing = false;
  let raf = 0;
  let lastProgressAt = 0;
  let disposed = false;
  let started = false;

  const ensureAudio = (): void => {
    if (audioCtx) return;
    const AudioCtor = window.AudioContext;
    if (!AudioCtor) return;
    audioCtx = new AudioCtor();
    const master = audioCtx.createGain();
    master.gain.value = 1;
    if (options.audible) master.connect(audioCtx.destination);
    streamDest = audioCtx.createMediaStreamDestination();
    master.connect(streamDest);
    for (const slot of slots) {
      const source = audioCtx.createMediaElementSource(slot.video);
      slot.gain = audioCtx.createGain();
      slot.gain.gain.value = 0;
      source.connect(slot.gain);
      slot.gain.connect(master);
    }
  };

  const loadSegment = async (slot: PlayerSlot, entry: TimelineEntry): Promise<void> => {
    const url = urls.get(entry.segment.sourceId);
    if (!url) throw new Error(`Arquivo do trecho "${entry.segment.title}" não encontrado.`);
    if (slot.sourceId !== entry.segment.sourceId) {
      slot.video.src = url;
      slot.sourceId = entry.segment.sourceId;
      await waitForEvent(slot.video, "loadedmetadata", 15000);
    }
    slot.video.pause();
    slot.video.currentTime = entry.segment.start;
    await waitForEvent(slot.video, "seeked", 15000);
  };

  const segmentGain = (segment: CompilationSegment): number =>
    project.normalizeVolume ? segment.gain : 1;

  const draw = (elapsed: number): void => {
    const current = timeline[currentIndex];
    if (!current) return;
    const active = slots[activeSlot]!;
    const other = slots[1 - activeSlot]!;
    let frame: TransitionFrame = transitionFrame("cut", 1, canvas.width);
    let outgoing: HTMLVideoElement | null = null;
    let incoming: HTMLVideoElement | null = active.video;
    let captionSegment = current.segment;
    let captionLocal = active.video.currentTime - current.segment.start;
    if (transitioning) {
      const next = timeline[currentIndex + 1];
      if (next && next.transitionDuration > 0) {
        const progress = (elapsed - next.startAt) / next.transitionDuration;
        frame = transitionFrame(next.segment.transition, progress, canvas.width);
        outgoing = active.video;
        incoming = other.video;
        captionSegment = next.segment;
        captionLocal = other.video.currentTime - next.segment.start;
        if (active.gain)
          active.gain.gain.value =
            segmentGain(current.segment) * (1 - Math.min(1, Math.max(0, progress)));
        if (other.gain)
          other.gain.gain.value = segmentGain(next.segment) * Math.min(1, Math.max(0, progress));
      }
    } else if (active.gain) {
      active.gain.gain.value = segmentGain(current.segment);
      if (other.gain) other.gain.gain.value = 0;
    }
    const caption = project.showCaptions
      ? (captionAt(captionSegment, captionLocal)?.text ?? null)
      : null;
    const hookAlpha = elapsed < 2.5 ? 1 : Math.max(0, 1 - (elapsed - 2.5) / 0.5);
    drawCompilationFrame(ctx, {
      width: canvas.width,
      height: canvas.height,
      outgoing,
      incoming,
      frame,
      caption,
      hookText: project.hookText,
      hookAlpha,
    });
  };

  const finish = (): void => {
    playing = false;
    cancelAnimationFrame(raf);
    for (const slot of slots) slot.video.pause();
    draw(total);
    options.onProgress?.(total, total);
    options.onEnded?.();
  };

  const tick = (): void => {
    if (!playing || disposed) return;
    const current = timeline[currentIndex];
    if (!current) {
      finish();
      return;
    }
    const active = slots[activeSlot]!;
    const other = slots[1 - activeSlot]!;
    const elapsed = current.startAt + (active.video.currentTime - current.segment.start);
    const next = timeline[currentIndex + 1];

    if (next && !transitioning && elapsed >= next.startAt) {
      transitioning = true;
      void other.video.play().catch(() => undefined);
      if (next.transitionDuration === 0) {
        active.video.pause();
        activeSlot = 1 - activeSlot;
        currentIndex += 1;
        transitioning = false;
        const following = timeline[currentIndex + 1];
        if (following) void loadSegment(active, following).catch(() => undefined);
      }
    } else if (transitioning && next && elapsed >= next.startAt + next.transitionDuration) {
      active.video.pause();
      if (active.gain) active.gain.gain.value = 0;
      activeSlot = 1 - activeSlot;
      currentIndex += 1;
      transitioning = false;
      const following = timeline[currentIndex + 1];
      if (following) void loadSegment(active, following).catch(() => undefined);
    }

    const nowEntry = timeline[currentIndex];
    if (!nowEntry) {
      finish();
      return;
    }
    const nowActive = slots[activeSlot]!;
    const nowElapsed = nowEntry.startAt + (nowActive.video.currentTime - nowEntry.segment.start);
    const isLast = currentIndex === timeline.length - 1;
    if (
      isLast &&
      !transitioning &&
      (nowActive.video.currentTime >= nowEntry.segment.end - 0.03 || nowActive.video.ended)
    ) {
      finish();
      return;
    }
    draw(Math.min(nowElapsed, total));
    const now = performance.now();
    if (now - lastProgressAt > 200) {
      lastProgressAt = now;
      options.onProgress?.(Math.min(nowElapsed, total), total);
    }
    raf = requestAnimationFrame(tick);
  };

  return {
    total,
    audioStream: () => streamDest?.stream ?? null,
    play: async () => {
      if (disposed || timeline.length === 0) return;
      ensureAudio();
      if (audioCtx && audioCtx.state === "suspended") await audioCtx.resume();
      if (!started) {
        started = true;
        const first = timeline[0]!;
        await loadSegment(slots[activeSlot]!, first);
        const second = timeline[1];
        if (second) await loadSegment(slots[1 - activeSlot]!, second);
        draw(0);
      }
      playing = true;
      try {
        await slots[activeSlot]!.video.play();
        if (transitioning) await slots[1 - activeSlot]!.video.play();
      } catch {
        playing = false;
        options.onError?.("O navegador bloqueou a reprodução. Toque em reproduzir de novo.");
        return;
      }
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    },
    pause: () => {
      playing = false;
      cancelAnimationFrame(raf);
      for (const slot of slots) slot.video.pause();
    },
    dispose: () => {
      disposed = true;
      playing = false;
      cancelAnimationFrame(raf);
      for (const slot of slots) {
        slot.video.pause();
        slot.video.removeAttribute("src");
        slot.video.load();
      }
      for (const url of urls.values()) URL.revokeObjectURL(url);
      if (audioCtx) void audioCtx.close().catch(() => undefined);
    },
  };
}

export interface CompilationExportOptions {
  project: CompilationProject;
  sources: CompilationSourceFile[];
  resolution?: 720 | 1080;
  onProgress?: (elapsed: number, total: number) => void;
  signal?: AbortSignal;
}

export interface CompilationExportResult {
  blob: Blob;
  extension: string;
  fileName: string;
  mimeType: string;
}

/**
 * Exporta o compilado como um único vídeo, gravando canvas + áudio em tempo
 * real na mesma sessão (um compilado de 10 min leva ~10 min exportando).
 */
export async function exportCompilation(
  options: CompilationExportOptions,
): Promise<CompilationExportResult> {
  const { project } = options;
  if (project.segments.length === 0) throw new Error("Adicione pelo menos um trecho ao compilado.");
  const candidates = getSupportedExportMimes((mime) => MediaRecorder.isTypeSupported(mime));
  const mimeType = candidates[0];
  if (!mimeType) throw new Error("Este navegador não suporta gravar vídeo (MediaRecorder).");
  const { width, height } = formatDimensions(project.format, options.resolution ?? 720);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const canvasStream = canvas.captureStream(30);

  return new Promise<CompilationExportResult>((resolve, reject) => {
    let settled = false;
    let recorder: MediaRecorder | null = null;
    const player = createCompilationPlayer({
      canvas,
      project,
      sources: options.sources,
      audible: false,
      onProgress: (elapsed, total) => options.onProgress?.(elapsed, total),
      onError: (message) => fail(new Error(message)),
      onEnded: () => {
        window.setTimeout(() => {
          if (recorder && recorder.state !== "inactive") recorder.stop();
        }, 350);
      },
    });
    const fail = (error: Error): void => {
      if (settled) return;
      settled = true;
      player.dispose();
      reject(error);
    };
    const onAbort = (): void => {
      if (recorder && recorder.state !== "inactive") recorder.stop();
      fail(new Error("Exportação cancelada."));
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    void (async () => {
      try {
        // Primeiro play() cria o grafo de áudio; só então ligamos o gravador
        // com as trilhas de vídeo do canvas + áudio dos players.
        await player.play();
        player.pause();
        const audioStream = player.audioStream();
        const tracks = [
          ...canvasStream.getVideoTracks(),
          ...(audioStream ? audioStream.getAudioTracks() : []),
        ];
        const stream = new MediaStream(tracks);
        const chunks: Blob[] = [];
        recorder = new MediaRecorder(stream, {
          mimeType,
          videoBitsPerSecond: (options.resolution ?? 720) === 1080 ? 8_000_000 : 5_000_000,
          audioBitsPerSecond: 160_000,
        });
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunks.push(event.data);
        };
        recorder.onerror = () => fail(new Error("A gravação do compilado falhou neste navegador."));
        recorder.onstop = () => {
          if (settled) return;
          settled = true;
          options.signal?.removeEventListener("abort", onAbort);
          player.dispose();
          try {
            const output = createValidatedExportOutput(chunks, mimeType);
            resolve({
              blob: output.blob,
              extension: output.ext,
              mimeType,
              fileName: createExportFileName(project.name, output.ext),
            });
          } catch (error) {
            reject(error instanceof Error ? error : new Error("Exportação inválida."));
          }
        };
        recorder.start(1000);
        await player.play();
      } catch (error) {
        fail(error instanceof Error ? error : new Error("Não consegui exportar o compilado."));
      }
    })();
  });
}

export interface ProbedVideo {
  duration: number;
  width: number;
  height: number;
  thumbnail: string | null;
}

/** Lê duração/dimensões e gera uma miniatura de um arquivo de vídeo. */
export async function probeVideoFile(blob: Blob): Promise<ProbedVideo> {
  const url = URL.createObjectURL(blob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "metadata";
  try {
    video.src = url;
    await waitForEvent(video, "loadedmetadata", 15000);
    let duration = video.duration;
    if (!Number.isFinite(duration)) {
      // Alguns WebM gravados não trazem duração nos metadados.
      video.currentTime = Number.MAX_SAFE_INTEGER;
      await waitForEvent(video, "durationchange", 5000);
      duration = video.duration;
    }
    let thumbnail: string | null = null;
    if (Number.isFinite(duration) && duration > 0) {
      video.currentTime = Math.min(1, duration / 2);
      await waitForEvent(video, "seeked", 10000);
      const canvas = document.createElement("canvas");
      const scale = video.videoWidth > 0 ? 320 / video.videoWidth : 1;
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      const ctx = canvas.getContext("2d");
      if (ctx && video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        thumbnail = canvas.toDataURL("image/jpeg", 0.72);
      }
    }
    return { duration, width: video.videoWidth, height: video.videoHeight, thumbnail };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(url);
  }
}

const MAX_DECODE_BYTES = 180 * 1024 * 1024;

/**
 * Mede o volume médio de cada trecho (decodificando o áudio da fonte uma
 * vez) e devolve os trechos com o ganho de normalização calculado. Fontes
 * muito grandes ou que falham mantêm ganho 1 — sem travar o compilado.
 */
export async function measureSegmentGains(
  segments: CompilationSegment[],
  sources: CompilationSourceFile[],
): Promise<CompilationSegment[]> {
  const byId = new Map(sources.map((source) => [source.id, source.blob]));
  const gains = new Map<string, number>();
  const sourceIds = [...new Set(segments.map((segment) => segment.sourceId))];
  for (const sourceId of sourceIds) {
    const blob = byId.get(sourceId);
    const own = segments.filter((segment) => segment.sourceId === sourceId);
    if (!blob || blob.size > MAX_DECODE_BYTES) continue;
    try {
      const buffer = await blob.arrayBuffer();
      const offline = new OfflineAudioContext(1, 1, 44100);
      const audio = await offline.decodeAudioData(buffer);
      const channels: Float32Array[] = [];
      for (let channel = 0; channel < Math.min(2, audio.numberOfChannels); channel += 1) {
        channels.push(audio.getChannelData(channel));
      }
      for (const segment of own) {
        const from = Math.floor(segment.start * audio.sampleRate);
        const to = Math.min(Math.floor(segment.end * audio.sampleRate), audio.length);
        if (to <= from) continue;
        const stride = Math.max(1, Math.floor((to - from) / 200000));
        const samples: number[] = [];
        for (let i = from; i < to; i += stride) {
          let value = 0;
          for (const channel of channels) value += channel[i] ?? 0;
          samples.push(value / channels.length);
        }
        gains.set(segment.id, normalizationGain(rmsFromSamples(samples)));
      }
    } catch {
      // Sem medição, o trecho fica com o volume original.
    }
  }
  return segments.map((segment) => ({
    ...segment,
    gain: gains.get(segment.id) ?? segment.gain,
  }));
}
