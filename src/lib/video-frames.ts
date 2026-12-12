import { MAX_VIDEO_SECONDS, planVisualSamples, type VisualSamplePoint } from "./visual-sampling";

export type CapturedVideoFrame = {
  index: number;
  time: number;
  blob: Blob;
  mimeType: "image/jpeg";
  width: number;
  height: number;
};

export type CaptureFramesOptions = {
  maxFrames?: number;
  maxWidth?: number;
  quality?: number;
  maxTotalBytes?: number;
  signal?: AbortSignal;
  onProgress?: (completed: number, total: number) => void;
};

const DEFAULT_MAX_TOTAL_BYTES = 24 * 1024 * 1024;
const EVENT_TIMEOUT_MS = 15_000;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

function waitForMediaEvent(
  video: HTMLVideoElement,
  successEvent: string,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error("A leitura de um quadro do vídeo demorou demais.")), EVENT_TIMEOUT_MS);
    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener(successEvent, onSuccess);
      video.removeEventListener("error", onError);
      signal?.removeEventListener("abort", onAbort);
    };
    const finish = (error?: Error) => {
      cleanup();
      if (error) reject(error);
      else resolve();
    };
    const onSuccess = () => finish();
    const onError = () => finish(new Error("O navegador não conseguiu decodificar este vídeo."));
    const onAbort = () => finish(new DOMException("Aborted", "AbortError"));
    video.addEventListener(successEvent, onSuccess, { once: true });
    video.addEventListener("error", onError, { once: true });
    signal?.addEventListener("abort", onAbort, { once: true });

    // Close the gap between the initial state check and listener registration.
    if (signal?.aborted) onAbort();
    else if (video.error) onError();
    else if (
      (successEvent === "loadedmetadata" && video.readyState >= HTMLMediaElement.HAVE_METADATA) ||
      (successEvent === "loadeddata" && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
    ) onSuccess();
  });
}

function canvasToJpeg(canvas: HTMLCanvasElement, quality: number, signal?: AbortSignal): Promise<Blob> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (signal?.aborted) {
        reject(new DOMException("Aborted", "AbortError"));
      } else if (!blob) {
        reject(new Error("Não foi possível gerar a imagem de um quadro."));
      } else {
        resolve(blob);
      }
    }, "image/jpeg", quality);
  });
}

function getCanvasSize(width: number, height: number, maxWidth: number) {
  const scale = Math.min(1, maxWidth / width);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Capture bounded JPEG evidence frames from a user-selected local video File.
 * Frames remain in browser memory as Blobs; this function does not upload,
 * persist, or send them to any AI provider.
 */
export async function captureVideoFrames(
  file: File,
  duration: number,
  options: CaptureFramesOptions = {},
): Promise<CapturedVideoFrame[]> {
  const {
    maxFrames = 60,
    maxWidth = 640,
    quality = 0.7,
    maxTotalBytes = DEFAULT_MAX_TOTAL_BYTES,
    signal,
    onProgress,
  } = options;

  if (!(file instanceof File) || file.size <= 0 || !file.type.startsWith("video/")) {
    throw new TypeError("Selecione um arquivo de vídeo válido.");
  }
  if (!Number.isInteger(maxWidth) || maxWidth < 64 || maxWidth > 1920) {
    throw new RangeError("A largura máxima dos quadros deve ficar entre 64 e 1920 pixels.");
  }
  if (!Number.isFinite(quality) || quality < 0.3 || quality > 0.95) {
    throw new RangeError("A qualidade das imagens deve ficar entre 0,3 e 0,95.");
  }
  if (!Number.isInteger(maxTotalBytes) || maxTotalBytes < 1024) {
    throw new RangeError("O limite total das imagens é inválido.");
  }

  const points: VisualSamplePoint[] = planVisualSamples(duration, maxFrames);
  throwIfAborted(signal);

  const video = document.createElement("video");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Este navegador não oferece suporte à captura de quadros.");

  const objectUrl = URL.createObjectURL(file);
  const frames: CapturedVideoFrame[] = [];
  let totalBytes = 0;

  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = objectUrl;
    video.load();

    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      await waitForMediaEvent(video, "loadedmetadata", signal);
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitForMediaEvent(video, "loadeddata", signal);
    }
    throwIfAborted(signal);

    if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > MAX_VIDEO_SECONDS) {
      throw new RangeError("A duração real do vídeo não é compatível com a análise.");
    }
    if (Math.abs(video.duration - duration) > 2) {
      throw new Error("A duração do vídeo mudou desde a preparação da análise. Reabra o arquivo.");
    }
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("O arquivo não contém uma imagem de vídeo decodificável.");
    }

    const size = getCanvasSize(video.videoWidth, video.videoHeight, maxWidth);
    canvas.width = size.width;
    canvas.height = size.height;

    for (const point of points) {
      throwIfAborted(signal);
      const target = Math.min(point.time, Math.max(0, video.duration - 0.05));
      if (Math.abs(video.currentTime - target) > 0.01) {
        const seeked = waitForMediaEvent(video, "seeked", signal);
        video.currentTime = target;
        await seeked;
      }
      throwIfAborted(signal);
      context.drawImage(video, 0, 0, size.width, size.height);
      const blob = await canvasToJpeg(canvas, quality, signal);
      totalBytes += blob.size;
      if (totalBytes > maxTotalBytes) {
        throw new RangeError("As imagens ultrapassaram o limite de memória. Reduza a duração ou a quantidade de quadros.");
      }
      frames.push({
        index: point.index,
        time: target,
        blob,
        mimeType: "image/jpeg",
        width: size.width,
        height: size.height,
      });
      onProgress?.(frames.length, points.length);
    }

    return frames;
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(objectUrl);
  }
}
