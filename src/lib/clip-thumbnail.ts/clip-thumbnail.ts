/**
 * Miniatura de clipe em memória (sem persistência, sem IndexedDB).
 *
 * Extrai um único quadro JPEG do vídeo no instante informado. Os chamadores
 * passam `clip.start + 1` (em segundos) para evitar o quadro inicial, que
 * costuma ser preto.
 *
 * Por que este helper não importa `captureVideoFrames` / `canvasToJpeg` de
 * `./video-frames`: `canvasToJpeg` é uma função interna daquele módulo (não
 * exportada) e `captureVideoFrames` amostra quadros a partir de 0s por meio
 * de `planVisualSamples(duration, maxFrames)` — ou seja, não consegue buscar
 * um instante arbitrário. Este helper segue o mesmo padrão daquele módulo
 * (elemento `<video>` + evento `seeked` + canvas 2D + JPEG com qualidade
 * 0,85) e busca o instante exato pedido.
 */

export interface ClipThumbnailOptions {
  /** Largura da miniatura em pixels. A altura preserva a proporção do vídeo. Padrão: 360. */
  width?: number;
  /** Qualidade do JPEG, de 0 a 1. Padrão: 0,85. */
  quality?: number;
}

export interface ClipThumbnail {
  /** Quadro capturado em JPEG. */
  blob: Blob;
  /** `URL.createObjectURL(blob)`. Quem chama deve liberar com `URL.revokeObjectURL`. */
  objectUrl: string;
  /** Instante capturado, em segundos (limitado à duração do vídeo). */
  time: number;
  /** Largura da miniatura, em pixels. */
  width: number;
  /** Altura da miniatura, em pixels. */
  height: number;
}

const DEFAULT_THUMBNAIL_WIDTH = 360;
const DEFAULT_JPEG_QUALITY = 0.85;
const THUMBNAIL_MIME_TYPE = "image/jpeg";
const SEEK_TIMEOUT_MS = 30_000;

function waitForVideoEvent(
  video: HTMLVideoElement,
  event: "loadedmetadata" | "seeked",
): Promise<void> {
  return new Promise((resolve, reject) => {
    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(
        new Error(
          `captureClipThumbnail: tempo esgotado aguardando o evento "${event}".`,
        ),
      );
    }, SEEK_TIMEOUT_MS);
    const onEvent = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(
        new Error("captureClipThumbnail: não foi possível carregar o vídeo."),
      );
    };
    const cleanup = () => {
      window.clearTimeout(timeoutId);
      video.removeEventListener(event, onEvent);
      video.removeEventListener("error", onError);
    };
    video.addEventListener(event, onEvent, { once: true });
    video.addEventListener("error", onError, { once: true });
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(
            new Error(
              "captureClipThumbnail: não foi possível gerar o JPEG da miniatura.",
            ),
          );
        }
      },
      THUMBNAIL_MIME_TYPE,
      quality,
    );
  });
}

/**
 * Captura 1 quadro JPEG do vídeo no instante `time` (em segundos).
 *
 * Retorna o `Blob` e uma `objectURL` em memória. Nada é persistido.
 */
export async function captureClipThumbnail(
  file: File,
  time: number,
  options: ClipThumbnailOptions = {},
): Promise<ClipThumbnail> {
  const width = options.width ?? DEFAULT_THUMBNAIL_WIDTH;
  const quality = options.quality ?? DEFAULT_JPEG_QUALITY;

  if (!Number.isFinite(time) || time < 0) {
    throw new RangeError("captureClipThumbnail: time deve ser um número >= 0.");
  }
  if (!Number.isFinite(width) || width <= 0) {
    throw new RangeError("captureClipThumbnail: width deve ser um número > 0.");
  }
  if (!Number.isFinite(quality) || quality <= 0 || quality > 1) {
    throw new RangeError(
      "captureClipThumbnail: quality deve estar entre 0 e 1.",
    );
  }
  if (!file.type.startsWith("video/")) {
    throw new TypeError(
      "captureClipThumbnail: file deve ser um arquivo de vídeo.",
    );
  }

  const sourceUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = sourceUrl;

  try {
    video.load();
    await waitForVideoEvent(video, "loadedmetadata");
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error(
        "captureClipThumbnail: não foi possível ler as dimensões do vídeo.",
      );
    }

    const duration = video.duration;
    const seekTime =
      Number.isFinite(duration) && duration > 0
        ? Math.min(time, Math.max(0, duration - 0.05))
        : time;
    video.currentTime = seekTime;
    await waitForVideoEvent(video, "seeked");

    const height = Math.max(
      1,
      Math.round((video.videoHeight * width) / video.videoWidth),
    );
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("captureClipThumbnail: canvas 2D indisponível.");
    }
    context.drawImage(video, 0, 0, width, height);

    const blob = await canvasToBlob(canvas, quality);
    return {
      blob,
      objectUrl: URL.createObjectURL(blob),
      time: seekTime,
      width,
      height,
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(sourceUrl);
  }
}

