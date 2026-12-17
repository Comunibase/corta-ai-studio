// Seguir rosto — orquestração de um corte (Passo 4).
// Amostra o vídeo do corte, detecta o maior rosto em cada amostra e
// devolve os `CropKeyframe`s que fazem o recorte vertical acompanhar o
// rosto. Nada aqui escreve no corte: quem chama decide o que fazer com
// os keyframes devolvidos (a UI do Passo 5 só aplica `onChange` depois
// de o usuário confirmar, e nunca apaga keyframes manuais sem aviso).
//
// Ordem de chamada (ver PASSO4-NOTA.md):
//   1. `loadFaceDetector()` (Passo 3) — uma vez, antes da primeira
//      execução; este módulo NÃO carrega o detector sozinho.
//   2. `trackFacesInClip({ sourceFile, start, end, ... })`
//   3. `onChange({ ...clip, framingMode: "focus", cropKeyframes })`
//
// O vídeo nunca sai do navegador: as amostras são quadros locais
// (`<video>` + canvas), a detecção roda no ONNX Runtime Web e nada é
// enviado para nenhum servidor.
// A amostragem segue o padrão de `video-frames.ts` (`<video>` + evento
// `seeked` + canvas 2D, com timeout e `AbortSignal`).

import type { CropKeyframe } from "./clips";
import { validateCropKeyframes } from "./crop-edit";
import { detectFaces } from "./face-detection";
import {
  faceTrackToCropKeyframes,
  largestFacePerSample,
  smoothFaceTrack,
  type FaceSample,
} from "./face-tracking";

// Saída vertical padrão da exportação (9:16): a fração visível depende
// só da proporção, não da resolução (720p e 1080p têm a mesma 9/16).
const DEFAULT_OUTPUT_WIDTH = 720;
const DEFAULT_OUTPUT_HEIGHT = 1280;

// Amostragem padrão: 1 quadro a cada 0,5 s (plano §3.3). Modo leve:
// 1 quadro por segundo e quadro de inferência de 256 px.
const DEFAULT_SAMPLE_STEP_SECONDS = 0.5;
const DEFAULT_INFERENCE_WIDTH = 320;
const LIGHT_SAMPLE_STEP_SECONDS = 1;
const LIGHT_INFERENCE_WIDTH = 256;

// Timeout de cada espera por evento de mídia, igual ao de `video-frames.ts`.
const EVENT_TIMEOUT_MS = 15_000;

const NO_FACE_ERROR_MESSAGE = "Não encontrei rosto neste corte — mantive o enquadramento atual.";

export type FaceTrackingProgress = {
  sampled: number;
  total: number;
  facesFound: number;
  percent: number;
};

export type FaceTrackingStats = {
  samples: number;
  withFace: number;
  keyframes: number;
  durationMs: number;
};

export type FaceTrackingResult = {
  keyframes: CropKeyframe[];
  stats: FaceTrackingStats;
};

export type TrackFacesInClipOptions = {
  sourceFile: Blob;
  start: number;
  end: number;
  // Passo da amostragem em segundos (padrão 0,5). No modo leve o passo
  // efetivo nunca fica abaixo de 1 s (só deixa a execução mais leve,
  // nunca mais pesada que o pedido).
  sampleStepSeconds?: number | undefined;
  // Largura do quadro de inferência em pixels (padrão 320). No modo leve
  // a largura efetiva nunca passa de 256.
  inferenceWidth?: number | undefined;
  // Modo leve para PC fraco / Android: passo de 1 s e inferência a 256 px.
  // A decisão de ligar o modo leve é de quem chama (a UI, que olha
  // `navigator.hardwareConcurrency <= 4`) — aqui ele só é aplicado.
  lightMode?: boolean | undefined;
  // Dimensões da saída de exportação (só a proporção importa para a
  // fração visível; padrão 720x1280 = 9:16).
  outputWidth?: number | undefined;
  outputHeight?: number | undefined;
  signal?: AbortSignal;
  onProgress?: ((progress: FaceTrackingProgress) => void) | undefined;
};

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
}

// Fração da largura original que cabe na saída em modo `focus`.
// Verificado contra `export-clip.ts` (l. 495–499):
//   scale = Math.max(W / vw, H / vh)          (modo "focus")
//   dw = vw * scale                           (largura desenhada)
//   dx = -(dw - W) * (cropX / 100)            (janela de recorte)
// A largura visível da fonte é W / scale, e a fração dela sobre a
// largura total é W / dw = min(1, (W / H) * (vh / vw)):
//   - quando o vídeo é mais largo que a saída (ex.: 16:9 em 9:16),
//     scale = H / vh e a fração é (W / H) * (vh / vw) < 1;
//   - quando o vídeo já é vertical (ou mais estreito que a saída),
//     scale = W / vw, dw = W e a fração é 1 — não há o que recortar.
// É exatamente a `visibleFraction` que `faceCenterToCropX` (Passo 2)
// espera, então prévia e MP4 exportado usam o mesmo recorte.
export function visibleFractionForFocus(
  videoWidth: number,
  videoHeight: number,
  outputWidth: number = DEFAULT_OUTPUT_WIDTH,
  outputHeight: number = DEFAULT_OUTPUT_HEIGHT,
): number {
  if (
    !Number.isFinite(videoWidth) || videoWidth <= 0 ||
    !Number.isFinite(videoHeight) || videoHeight <= 0 ||
    !Number.isFinite(outputWidth) || outputWidth <= 0 ||
    !Number.isFinite(outputHeight) || outputHeight <= 0
  ) {
    throw new TypeError("Dimensões de vídeo ou de saída inválidas para o cálculo da fração visível.");
  }
  return Math.min(1, (outputWidth / outputHeight) * (videoHeight / videoWidth));
}

// Tamanho do quadro de inferência, mantendo a proporção do vídeo
// (mesma regra de `getCanvasSize` em `video-frames.ts`): nunca amplia,
// só reduz até `inferenceWidth` de largura.
export function getInferenceSize(
  videoWidth: number,
  videoHeight: number,
  inferenceWidth: number,
): { width: number; height: number } {
  if (
    !Number.isFinite(videoWidth) || videoWidth <= 0 ||
    !Number.isFinite(videoHeight) || videoHeight <= 0 ||
    !Number.isFinite(inferenceWidth) || inferenceWidth <= 0
  ) {
    throw new TypeError("Dimensões inválidas para o quadro de inferência.");
  }
  const scale = Math.min(1, inferenceWidth / videoWidth);
  return {
    width: Math.max(1, Math.round(videoWidth * scale)),
    height: Math.max(1, Math.round(videoHeight * scale)),
  };
}

// Instantes de amostragem do corte: `start`, depois a cada
// `sampleStepSeconds`, e sempre o instante final `end` (mesmo quando
// não cai na grade do passo — é ele que vira o último keyframe).
export function planFaceTrackingSamples(
  start: number,
  end: number,
  sampleStepSeconds: number,
): number[] {
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new TypeError("Intervalo do corte inválido para o seguimento de rosto.");
  }
  if (!Number.isFinite(sampleStepSeconds) || sampleStepSeconds <= 0) {
    throw new TypeError("Passo de amostragem inválido para o seguimento de rosto.");
  }
  const steps = Math.floor((end - start) / sampleStepSeconds + 1e-9);
  const times: number[] = [];
  for (let index = 0; index <= steps; index++) {
    times.push(start + index * sampleStepSeconds);
  }
  const last = times[times.length - 1]!;
  if (end - last > 1e-9) times.push(end);
  return times;
}

// Quantidade de amostras que `planFaceTrackingSamples` devolveria.
// Pura: a UI usa para mostrar "N amostras" antes mesmo de começar.
export function estimateFaceTrackingSamples(
  start: number,
  end: number,
  sampleStepSeconds: number,
): number {
  return planFaceTrackingSamples(start, end, sampleStepSeconds).length;
}

// Espera por um evento de mídia do `<video>` com timeout e cancelamento
// — mesmo padrão de `waitForMediaEvent` em `video-frames.ts`.
function waitForVideoEvent(
  video: HTMLVideoElement,
  successEvent: string,
  signal?: AbortSignal,
): Promise<void> {
  throwIfAborted(signal);
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(
      () => finish(new Error("A leitura de um quadro do vídeo demorou demais.")),
      EVENT_TIMEOUT_MS,
    );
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

    // Fecha o vão entre a checagem inicial e o registro dos listeners.
    // Só `loadedmetadata`/`loadeddata` têm checagem imediata: para
    // `seeked` ela seria errada — no momento do registro o vídeo ainda
    // não está buscando (`seeking === false`), e o `currentTime` só é
    // atribuído depois desta chamada (ver o laço abaixo).
    if (signal?.aborted) onAbort();
    else if (video.error) onError();
    else if (
      (successEvent === "loadedmetadata" && video.readyState >= HTMLMediaElement.HAVE_METADATA) ||
      (successEvent === "loadeddata" && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA)
    ) onSuccess();
  });
}

function validateOptions(options: TrackFacesInClipOptions): void {
  const { sourceFile, start, end, sampleStepSeconds, inferenceWidth, outputWidth, outputHeight } = options;
  if (!(sourceFile instanceof Blob) || sourceFile.size <= 0) {
    throw new TypeError("Selecione um arquivo de vídeo válido.");
  }
  if (sourceFile.type !== "" && !sourceFile.type.startsWith("video/")) {
    throw new TypeError("Selecione um arquivo de vídeo válido.");
  }
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
    throw new TypeError("Intervalo do corte inválido para o seguimento de rosto.");
  }
  if (sampleStepSeconds !== undefined && (!Number.isFinite(sampleStepSeconds) || sampleStepSeconds < 0.1 || sampleStepSeconds > 10)) {
    throw new TypeError("O passo de amostragem deve ficar entre 0,1 e 10 segundos.");
  }
  if (inferenceWidth !== undefined && (!Number.isInteger(inferenceWidth) || inferenceWidth < 64 || inferenceWidth > 640)) {
    throw new TypeError("A largura do quadro de inferência deve ficar entre 64 e 640 pixels.");
  }
  if (outputWidth !== undefined && (!Number.isFinite(outputWidth) || outputWidth <= 0)) {
    throw new TypeError("Largura de saída inválida.");
  }
  if (outputHeight !== undefined && (!Number.isFinite(outputHeight) || outputHeight <= 0)) {
    throw new TypeError("Altura de saída inválida.");
  }
}

// Amostra o corte, detecta o maior rosto por amostra e devolve os
// keyframes de enquadramento. O detector precisa já estar carregado
// (`loadFaceDetector()`, Passo 3): se não estiver, `detectFaces`
// rejeita com o erro "ainda não foi carregado" — este módulo nunca
// carrega o modelo sozinho, para quem chama decidir quando pagar o
// custo do carregamento.
//
// Erros (promessa rejeitada, nada é escrito — este módulo nunca toca
// no corte, só devolve keyframes):
//   - sem rosto em nenhuma amostra: `Error("Não encontrei rosto neste
//     corte — mantive o enquadramento atual.")` — quem chama mantém os
//     keyframes existentes;
//   - cancelamento (`AbortSignal`): `DOMException` "AbortError", em
//     qualquer ponto do laço — a URL do objeto é revogada no `finally`;
//   - vídeo ilegível / detector não carregado: o erro original é
//     repassado, sem keyframes.
export async function trackFacesInClip(options: TrackFacesInClipOptions): Promise<FaceTrackingResult> {
  validateOptions(options);
  const { sourceFile, start, end, lightMode = false, signal, onProgress } = options;
  const startedAt = performance.now();
  throwIfAborted(signal);

  // O modo leve só deixa a execução mais leve, nunca mais pesada que o
  // pedido: passo mínimo de 1 s e largura máxima de 256 px.
  const sampleStepSeconds = lightMode
    ? Math.max(options.sampleStepSeconds ?? DEFAULT_SAMPLE_STEP_SECONDS, LIGHT_SAMPLE_STEP_SECONDS)
    : (options.sampleStepSeconds ?? DEFAULT_SAMPLE_STEP_SECONDS);
  const inferenceWidth = lightMode
    ? Math.min(options.inferenceWidth ?? DEFAULT_INFERENCE_WIDTH, LIGHT_INFERENCE_WIDTH)
    : (options.inferenceWidth ?? DEFAULT_INFERENCE_WIDTH);
  const outputWidth = options.outputWidth ?? DEFAULT_OUTPUT_WIDTH;
  const outputHeight = options.outputHeight ?? DEFAULT_OUTPUT_HEIGHT;

  const sampleTimes = planFaceTrackingSamples(start, end, sampleStepSeconds);
  const total = sampleTimes.length;

  const video = document.createElement("video");
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Este navegador não oferece suporte à captura de quadros.");
  const objectUrl = URL.createObjectURL(sourceFile);

  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = objectUrl;
    video.load();

    if (video.readyState < HTMLMediaElement.HAVE_METADATA) {
      await waitForVideoEvent(video, "loadedmetadata", signal);
    }
    if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      await waitForVideoEvent(video, "loadeddata", signal);
    }
    throwIfAborted(signal);

    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error("O arquivo não contém um vídeo decodificável.");
    }
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error("O arquivo não contém uma imagem de vídeo decodificável.");
    }

    const size = getInferenceSize(video.videoWidth, video.videoHeight, inferenceWidth);
    canvas.width = size.width;
    canvas.height = size.height;
    const visibleFraction = visibleFractionForFocus(video.videoWidth, video.videoHeight, outputWidth, outputHeight);

    const samples: FaceSample[] = [];
    let facesFound = 0;

    for (let index = 0; index < sampleTimes.length; index++) {
      throwIfAborted(signal);
      const t = sampleTimes[index]!;
      // Buscar até o fim do arquivo pode não produzir quadro: limitar
      // ao mesmo `duration - 0,05` que `video-frames.ts` usa.
      const target = Math.min(t, Math.max(0, video.duration - 0.05));
      if (Math.abs(video.currentTime - target) > 0.01) {
        const seeked = waitForVideoEvent(video, "seeked", signal);
        video.currentTime = target;
        await seeked;
      }
      throwIfAborted(signal);
      context.drawImage(video, 0, 0, size.width, size.height);
      const imageData = context.getImageData(0, 0, size.width, size.height);
      // O detector já tem de estar carregado (Passo 3): sem ele,
      // `detectFaces` rejeita e nada é escrito.
      const faces = await detectFaces(imageData, signal ? { signal } : undefined);
      throwIfAborted(signal);
      const largest = largestFacePerSample(faces);
      // `cx`/`cy`/`w` em % do quadro de inferência — é o que
      // `smoothFaceTrack` (Passo 2) espera. Com
      // `exactOptionalPropertyTypes`, a amostra sem rosto omite as
      // chaves, nunca passa `undefined`.
      const sample: FaceSample = largest
        ? {
            t,
            found: true,
            cx: (100 * largest.cx) / size.width,
            cy: (100 * largest.cy) / size.height,
            w: (100 * largest.w) / size.width,
          }
        : { t, found: false };
      samples.push(sample);
      if (largest) facesFound += 1;
      onProgress?.({
        sampled: index + 1,
        total,
        facesFound,
        percent: Math.round(((index + 1) / total) * 100),
      });
    }

    // Sem rosto em nenhuma amostra: não tocar nos keyframes existentes.
    // O erro diz isso na mensagem, para a UI só mostrar o aviso.
    if (facesFound === 0) throw new Error(NO_FACE_ERROR_MESSAGE);

    const points = smoothFaceTrack(samples);
    const keyframes = faceTrackToCropKeyframes(points, start, end, visibleFraction);
    // Rede de segurança: a decimação do Passo 2 já garante no máximo
    // 20 keyframes válidos — se algo escapar, falhar aqui é melhor do
    // que devolver keyframes que `crop-edit.ts` rejeitaria depois.
    validateCropKeyframes(keyframes, end, start);

    return {
      keyframes,
      stats: {
        samples: total,
        withFace: facesFound,
        keyframes: keyframes.length,
        durationMs: Math.round(performance.now() - startedAt),
      },
    };
  } finally {
    video.pause();
    video.removeAttribute("src");
    video.load();
    canvas.width = 0;
    canvas.height = 0;
    URL.revokeObjectURL(objectUrl);
  }
}
