// Browser-only: render a vertical 9:16 clip with burned-in captions using canvas + MediaRecorder.
import { captionCueAt, MAX_CLIP_SECONDS, MIN_CLIP_SECONDS, type CaptionCue, type CaptionStyle, validateCaptionCues, validateCaptionStyle, DEFAULT_CAPTION_STYLE } from "./clips";

export type ExportOptions = {
  src: string;
  start: number;
  end: number;
  cropX: number; // 0..100 horizontal focus
  captionCues: CaptionCue[];
  captions: boolean;
  includeAudio: boolean;
  captionStyle: CaptionStyle;
  resolution: 720 | 1080;
  onProgress?: (p: number) => void;
  signal?: AbortSignal;
};



function pickMime() {
  const options = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  return options.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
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
  video: HTMLVideoElement,
  event: "loadedmetadata" | "seeked",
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

export async function exportClip(opts: ExportOptions): Promise<{ blob: Blob; ext: string }> {
  throwIfAborted(opts.signal);
  validateExportRange(opts.start, opts.end, opts.cropX);
  validateExportResolution(opts.resolution);
  if (!validateCaptionCues(opts.captionCues)) throw new Error("As legendas deste corte contêm dados inválidos.");
  if (!validateCaptionStyle(opts.captionStyle ?? DEFAULT_CAPTION_STYLE)) throw new Error("O estilo das legendas é inválido.");
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") {
    throw new Error("Seu navegador não suporta exportar vídeo. Tente no Chrome atualizado.");
  }
  const mime = pickMime();
  if (!mime) throw new Error("Seu navegador não oferece um formato de vídeo compatível para exportação.");

  const video = document.createElement("video");
  video.preload = "auto";
  video.playsInline = true;
  video.muted = false;
  let audioCtx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let raf = 0;

  const cleanup = () => {
    cancelAnimationFrame(raf);
    video.pause();
    if (stream) stream.getTracks().forEach((track) => track.stop());
    if (audioCtx && audioCtx.state !== "closed") void audioCtx.close().catch(() => undefined);
    video.removeAttribute("src");
    video.load();
  };

  try {
    const metadata = waitForMediaEvent(video, "loadedmetadata", opts.signal);
    video.src = opts.src;
    video.load();
    await metadata;
    throwIfAborted(opts.signal);
    if (!Number.isFinite(video.duration) || opts.end > video.duration + 0.25 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      throw new Error("O vídeo não possui duração ou dimensões válidas para este corte.");
    }

    if (Math.abs(video.currentTime - opts.start) > 0.01) {
      const seeked = waitForMediaEvent(video, "seeked", opts.signal);
      video.currentTime = opts.start;
      await seeked;
    }
    throwIfAborted(opts.signal);

    const canvas = document.createElement("canvas");
    const W = opts.resolution;
    const H = Math.round(W * 16 / 9);
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Não foi possível preparar o quadro de exportação.");

    audioCtx = new AudioContext();
    const source = audioCtx.createMediaElementSource(video);
    const audioDestination = audioCtx.createMediaStreamDestination();
    if (opts.includeAudio) source.connect(audioDestination);
    stream = new MediaStream([
      ...canvas.captureStream(30).getVideoTracks(),
      ...(opts.includeAudio ? audioDestination.stream.getAudioTracks() : []),
    ]);
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: opts.resolution === 1080 ? 8_000_000 : 4_000_000 });

    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    const cropX = opts.cropX;
    const dx = -(dw - W) * (cropX / 100);
    const dy = -(dh - H) / 2;
    const draw = () => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(video, dx, dy, dw, dh);
      if (opts.captions) {
        const text = captionCueAt(opts.captionCues, video.currentTime);
        if (text) {
          const scaleFactor = W / 1080;
          const style = opts.captionStyle ?? DEFAULT_CAPTION_STYLE;
          const fontSize = style.fontSize * scaleFactor;
          ctx.font = "800 " + fontSize + "px " + (style.fontFamily === "serif" ? "Georgia, serif" : style.fontFamily === "system" ? "system-ui, sans-serif" : "Arial, sans-serif");
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.lineJoin = "round";
          const lines = wrap(ctx, text, W - 150 * scaleFactor);
          const lineHeight = fontSize * 1.16;
          const firstY = H * (style.positionY / 100) - ((lines.length - 1) * lineHeight) / 2;
          lines.forEach((line, index) => {
            const y = firstY + index * lineHeight;
            if (style.preset === "classic") {
              ctx.lineWidth = 10 * scaleFactor;
              ctx.strokeStyle = "rgba(0,0,0,0.92)";
              ctx.strokeText(line, W / 2, y);
              ctx.fillStyle = style.color;
              ctx.fillText(line, W / 2, y);
            } else if (style.preset === "minimal") {
              ctx.lineWidth = 5 * scaleFactor;
              ctx.strokeStyle = "rgba(0,0,0,0.75)";
              ctx.strokeText(line, W / 2, y);
              ctx.fillStyle = style.color;
              ctx.fillText(line, W / 2, y);
            } else {
              const metrics = ctx.measureText(line);
              const padX = 22 * scaleFactor;
              const padY = 12 * scaleFactor;
              const boxW = Math.min(W - 48 * scaleFactor, metrics.width + padX * 2);
              ctx.fillStyle = style.backgroundColor + "d1";
              ctx.beginPath();
              ctx.roundRect((W - boxW) / 2, y - fontSize * 0.58 - padY, boxW, fontSize * 1.16 + padY * 2, 16 * scaleFactor);
              ctx.fill();
              ctx.fillStyle = style.color;
              ctx.fillText(line, W / 2, y);
            }
          });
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
            cleanup();
            reject(stopFailure);
          }
        } else {
          cleanup();
          reject(error ?? new Error("A gravação foi interrompida antes de iniciar."));
        }
      };
      const onAbort = () => finish(new DOMException("Aborted", "AbortError"));
      recorder!.ondataavailable = (event) => {
        if (event.data.size) parts.push(event.data);
      };
      recorder!.onerror = () => finish(new Error("O navegador encontrou um erro durante a exportação."));
      recorder!.onstop = () => {
        cleanup();
        if (stopError) {
          reject(stopError);
          return;
        }
        resolve({
          blob: new Blob(parts, { type: mime.split(";")[0] ?? mime }),
          ext: mime.includes("mp4") ? "mp4" : "webm",
        });
      };
      opts.signal?.addEventListener("abort", onAbort, { once: true });
      try {
        throwIfAborted(opts.signal);
        draw();
        recorder!.start(250);
        void audioCtx!.resume().then(() => {
          throwIfAborted(opts.signal);
          return video.play();
        }).then(() => {
          const loop = () => {
            if (stopped) return;
            draw();
            const current = video.currentTime;
            opts.onProgress?.(Math.min(1, Math.max(0, (current - opts.start) / (opts.end - opts.start))));
            if (current >= opts.end || video.ended) {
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
    cleanup();
    throw error;
  }
}
