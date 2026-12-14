// Seguir rosto — funções puras (Passo 2).
// Nenhum DOM, nenhum ONNX Runtime e nenhuma amostragem de vídeo aqui:
// este módulo só decodifica as saídas brutas do YuNet e transforma a
// posição do rosto em keyframes de enquadramento (`CropKeyframe`).
// A detecção em si (ORT Web) vive em `face-detection.ts` (Passo 3) e a
// amostragem do vídeo em `face-tracking-run.ts` (Passo 4).
// Decodificação validada no spike (Passo 0) contra o `rosto.py` do
// app de referência no mesmo quadro: mesma contagem de rostos, IoU 0,85–0,88 e
// centro-x a no máximo 0,36 ponto percentual de diferença.
// Modelo: `public/models/face_detection_yunet_2026may.onnx` (MIT).

import type { CropKeyframe } from "./clips";

// Limites do YuNet — os mesmos do `rosto.py` do app de referência.
export const YUNET_STRIDES = [8, 16, 32] as const;
export const YUNET_SCORE_THRESHOLD = 0.7;
export const YUNET_NMS_IOU_THRESHOLD = 0.3;
export const YUNET_TOP_K = 5000;
export const FACE_TRACK_MAX_KEYFRAMES = 20;

const PAD_MULTIPLE = 32;

// Uma saída bruta do modelo: o tensor como o ORT devolve (`data` é um
// `Float32Array` na prática; `ArrayLike<number>` aceita também arrays
// comuns, o que facilita os testes com tensores sintéticos).
export type YuNetTensor = { data: ArrayLike<number> };
export type YuNetOutputs = Record<string, YuNetTensor>;

// Rosto detectado, em pixels do quadro de inferência. `cx`/`cy` são o
// centro da caixa (a coordenada que move o `cropX` é o `cx`).
export type FaceDetection = {
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  score: number;
  landmarks: [number, number][];
};

// Uma amostra do corte: o maior rosto daquele instante, ou a ausência
// dele. `cx`/`cy`/`w` são em % do quadro. Com `exactOptionalPropertyTypes`
// ativo, uma amostra sem rosto omite as chaves — nunca passa `undefined`.
export type FaceSample = {
  t: number;
  found: boolean;
  cx?: number | undefined;
  cy?: number | undefined;
  w?: number | undefined;
};

// Um ponto da trajetória já preenchida e suavizada, pronto para virar
// keyframe. `found` diz se a amostra original tinha rosto (`false` =
// posição herdada da última amostra com rosto).
export type FaceTrackPoint = {
  t: number;
  cx: number;
  cy: number;
  w: number;
  found: boolean;
};

export type FaceTrackToCropKeyframesOptions = {
  // Variação mínima de `cropX` (%) para guardar um novo keyframe.
  minChangePct?: number | undefined;
  // Intervalo máximo (s) sem guardar um keyframe, mesmo sem movimento.
  maxGapSeconds?: number | undefined;
};

function clamp01(value: number): number {
  return value < 0 ? 0 : value > 1 ? 1 : value;
}

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function iou(a: FaceDetection, b: FaceDetection): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union <= 0 ? 0 : inter / union;
}

// Decodifica as 12 saídas brutas do YuNet (`cls_*`, `obj_*`, `bbox_*`,
// `kps_*` nos strides 8, 16 e 32) em caixas de rosto, já com NMS.
// As âncoras são implícitas na grelha de cada escala: uma âncora por
// célula `(r, c)`, com centro `(c, r) * stride`.
//   score = sqrt(clamp(cls, 0, 1) * clamp(obj, 0, 1))  — NÃO é `cls * obj`
//   (confirmado no spike: com `cls * obj` o score da lena seria 0,83 em
//   vez de 0,91 e rostos mais fracos seriam perdidos)
//   cx = (c + bbox_dx) * stride;  cy = (r + bbox_dy) * stride
//   w  = exp(bbox_dw) * stride;   h  = exp(bbox_dh) * stride
//   landmarks: (kps + c) * stride, (kps + r) * stride
// A entrada é completada (padding) até múltiplo de 32 antes da inferência,
// por isso a grelha usa as dimensões com padding, não as originais.
// Lança `Error` quando falta uma saída ou o tamanho de um tensor não bate
// com a grelha esperada — um tensor truncado decodificaria lixo em silêncio.
export function decodeYuNetOutputs(
  outputs: YuNetOutputs,
  inputWidth: number,
  inputHeight: number,
): FaceDetection[] {
  if (!Number.isFinite(inputWidth) || inputWidth <= 0 || !Number.isFinite(inputHeight) || inputHeight <= 0) {
    throw new TypeError("Dimensões do quadro de inferência inválidas.");
  }
  const padWidth = Math.ceil(inputWidth / PAD_MULTIPLE) * PAD_MULTIPLE;
  const padHeight = Math.ceil(inputHeight / PAD_MULTIPLE) * PAD_MULTIPLE;
  const faces: FaceDetection[] = [];

  for (const stride of YUNET_STRIDES) {
    const cols = Math.floor(padWidth / stride);
    const rows = Math.floor(padHeight / stride);
    const anchors = rows * cols;
    const cls = outputs[`cls_${stride}`];
    const obj = outputs[`obj_${stride}`];
    const bbox = outputs[`bbox_${stride}`];
    const kps = outputs[`kps_${stride}`];
    if (!cls || !obj || !bbox || !kps) {
      throw new Error(`Saída do YuNet ausente para o stride ${stride} (esperadas cls_${stride}, obj_${stride}, bbox_${stride} e kps_${stride}).`);
    }
    if (cls.data.length !== anchors) {
      throw new Error(`cls_${stride}: esperadas ${anchors} âncoras, vieram ${cls.data.length}.`);
    }
    if (obj.data.length !== anchors) {
      throw new Error(`obj_${stride}: esperadas ${anchors} âncoras, vieram ${obj.data.length}.`);
    }
    if (bbox.data.length !== anchors * 4) {
      throw new Error(`bbox_${stride}: esperados ${anchors * 4} valores, vieram ${bbox.data.length}.`);
    }
    if (kps.data.length !== anchors * 10) {
      throw new Error(`kps_${stride}: esperados ${anchors * 10} valores, vieram ${kps.data.length}.`);
    }

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const score = Math.sqrt(clamp01(cls.data[idx]!) * clamp01(obj.data[idx]!));
        if (score < YUNET_SCORE_THRESHOLD) continue;
        const cx = (c + bbox.data[idx * 4]!) * stride;
        const cy = (r + bbox.data[idx * 4 + 1]!) * stride;
        const w = Math.exp(bbox.data[idx * 4 + 2]!) * stride;
        const h = Math.exp(bbox.data[idx * 4 + 3]!) * stride;
        const landmarks: [number, number][] = [];
        for (let n = 0; n < 5; n++) {
          landmarks.push([
            (kps.data[idx * 10 + 2 * n]! + c) * stride,
            (kps.data[idx * 10 + 2 * n + 1]! + r) * stride,
          ]);
        }
        faces.push({ x: cx - w / 2, y: cy - h / 2, w, h, cx, cy, score, landmarks });
      }
    }
  }

  return nonMaxSuppression(faces, YUNET_NMS_IOU_THRESHOLD, YUNET_TOP_K);
}

// Supressão de não-máximos: ordena por score (maior primeiro) e descarta
// toda caixa com IoU acima do limiar em relação a uma caixa já mantida.
// `topK` limita quantas caixas sobrevivem (padrão 5000).
export function nonMaxSuppression(
  detections: FaceDetection[],
  iouThreshold: number = YUNET_NMS_IOU_THRESHOLD,
  topK: number = YUNET_TOP_K,
): FaceDetection[] {
  if (!Number.isFinite(iouThreshold) || iouThreshold < 0 || iouThreshold > 1) {
    throw new TypeError("Limiar de IoU do NMS inválido.");
  }
  if (!Number.isFinite(topK) || topK < 0) {
    throw new TypeError("topK do NMS inválido.");
  }
  const order = detections.map((_, index) => index).sort((a, b) => detections[b]!.score - detections[a]!.score);
  const suppressed = new Array<boolean>(detections.length).fill(false);
  const kept: FaceDetection[] = [];
  for (const i of order) {
    if (suppressed[i]) continue;
    kept.push(detections[i]!);
    if (kept.length >= topK) break;
    for (const j of order) {
      if (j === i || suppressed[j]) continue;
      if (iou(detections[i]!, detections[j]!) > iouThreshold) suppressed[j] = true;
    }
  }
  return kept;
}

// Maior rosto da amostra — maior largura = quem está mais perto da câmera
// (regra do `rosto.py`). Retorna `undefined` quando não há rosto.
export function largestFacePerSample(detections: FaceDetection[]): FaceDetection | undefined {
  let largest: FaceDetection | undefined;
  for (const detection of detections) {
    if (!largest || detection.w > largest.w) largest = detection;
  }
  return largest;
}

// Preenche as falhas e suaviza a trajetória do centro-x.
// 1. Amostras sem rosto herdam a última posição conhecida ("fica onde
//    estava", regra do `seguir.py`); amostras antes do primeiro rosto
//    herdam a posição do primeiro rosto encontrado.
// 2. Mediana móvel de janela 3 sobre `cx` (tira saltos de 1 quadro).
// 3. Suavização exponencial `x <- 0,35 * novo + 0,65 * anterior` — sem
//    ela a câmera "treme", porque o Corta interpola os keyframes em
//    tempo real.
// Retorna `[]` quando nenhuma amostra tem rosto.
export function smoothFaceTrack(samples: FaceSample[]): FaceTrackPoint[] {
  const firstFound = samples.find(
    (sample) => sample.found && sample.cx !== undefined && sample.cy !== undefined && sample.w !== undefined,
  );
  if (!firstFound || firstFound.cx === undefined || firstFound.cy === undefined || firstFound.w === undefined) {
    return [];
  }
  // Preenchimento: última posição conhecida (ou a primeira, no início).
  const filled: FaceTrackPoint[] = [];
  let lastKnown: FaceTrackPoint | undefined;
  for (const sample of samples) {
    if (sample.found && sample.cx !== undefined && sample.cy !== undefined && sample.w !== undefined) {
      lastKnown = { t: sample.t, cx: sample.cx, cy: sample.cy, w: sample.w, found: true };
    } else if (lastKnown) {
      lastKnown = { ...lastKnown, t: sample.t, found: false };
    } else {
      lastKnown = { t: sample.t, cx: firstFound.cx, cy: firstFound.cy, w: firstFound.w, found: false };
    }
    filled.push(lastKnown);
  }
  // Mediana móvel de janela 3 sobre `cx`.
  const medianCx = filled.map((point, index) => {
    const neighbours = [filled[index - 1]?.cx, point.cx, filled[index + 1]?.cx].filter(
      (value): value is number => value !== undefined,
    );
    const sorted = [...neighbours].sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)]!;
  });
  // Suavização exponencial sobre o `cx` já filtrado pela mediana.
  const smoothed: FaceTrackPoint[] = [];
  let previousX = medianCx[0]!;
  for (let index = 0; index < filled.length; index++) {
    const x = index === 0 ? medianCx[0]! : 0.35 * medianCx[index]! + 0.65 * previousX;
    previousX = x;
    smoothed.push({ ...filled[index]!, cx: x });
  }
  return smoothed;
}

// Centro do rosto (%) -> posição da janela de recorte (`cropX`, 0–100).
// O `cropX` não é o centro do rosto: é a posição da janela. Em `focus`
// vertical, a fração visível da largura original é `visibleFraction`
// (`W / dw`, o mesmo `scale` de `export-clip.ts`):
//   cropX = clamp((cx/100 - visível/2) / (1 - visível) * 100, 0, 100)
// Se `visível >= 1` o vídeo já é vertical (ou mais estreito que a saída),
// não há o que recortar — o recorte fica no centro (50).
export function faceCenterToCropX(faceCxPct: number, visibleFraction: number): number {
  if (!Number.isFinite(faceCxPct) || !Number.isFinite(visibleFraction)) {
    throw new TypeError("Centro do rosto ou fração visível inválidos.");
  }
  if (visibleFraction >= 1) return 50;
  const visible = Math.max(0, visibleFraction);
  return clamp(((faceCxPct / 100 - visible / 2) / (1 - visible)) * 100, 0, 100);
}

// Trajetória suavizada -> keyframes de enquadramento (`CropKeyframe`).
// `at` é em segundos absolutos, como em `crop-edit.ts` (`getCropXAtTime`
// compara `at` com o tempo absoluto do vídeo).
// Decimação para no máximo 20 keyframes (limite de `validateCropKeyframes`):
// guarda um keyframe quando `|x - último guardado| >= limiar` ou a cada
// `maxGapSeconds` sem mudança; sempre guarda o primeiro e o último
// instante; se ainda passar de 20, o limiar sobe (2% -> 3% -> 5% -> ...)
// até caber. Todos com `easing: "linear"`.
export function faceTrackToCropKeyframes(
  points: FaceTrackPoint[],
  clipStart: number,
  clipEnd: number,
  visibleFraction: number,
  options: FaceTrackToCropKeyframesOptions = {},
): CropKeyframe[] {
  if (!Number.isFinite(clipStart) || !Number.isFinite(clipEnd) || clipEnd <= clipStart) {
    throw new TypeError("Intervalo do corte inválido.");
  }
  if (!Number.isFinite(visibleFraction)) {
    throw new TypeError("Fração visível inválida.");
  }
  const inRange = points
    .filter((point) => Number.isFinite(point.t) && point.t >= clipStart && point.t <= clipEnd)
    .sort((a, b) => a.t - b.t);
  if (inRange.length === 0) return [];

  const minChangePct = options.minChangePct ?? 2;
  const maxGapSeconds = options.maxGapSeconds ?? 5;
  if (!Number.isFinite(minChangePct) || minChangePct <= 0 || !Number.isFinite(maxGapSeconds) || maxGapSeconds <= 0) {
    throw new TypeError("Opções de decimação inválidas.");
  }

  const decimate = (threshold: number): CropKeyframe[] => {
    const keyframes: CropKeyframe[] = [];
    let lastKept: CropKeyframe | undefined;
    for (const point of inRange) {
      const x = faceCenterToCropX(point.cx, visibleFraction);
      if (!lastKept) {
        lastKept = { at: point.t, x, easing: "linear" };
        keyframes.push(lastKept);
        continue;
      }
      if (Math.abs(x - lastKept.x) >= threshold || point.t - lastKept.at >= maxGapSeconds) {
        // `at` duplicado não pode acontecer (instantes repetidos seriam o
        // mesmo ponto), mas se acontecer, atualiza em vez de duplicar.
        if (point.t === lastKept.at) {
          lastKept.x = x;
        } else {
          lastKept = { at: point.t, x, easing: "linear" };
          keyframes.push(lastKept);
        }
      }
    }
    // Sempre preservar o último instante.
    const lastPoint = inRange[inRange.length - 1]!;
    const lastX = faceCenterToCropX(lastPoint.cx, visibleFraction);
    if (lastKept && lastPoint.t !== lastKept.at) {
      keyframes.push({ at: lastPoint.t, x: lastX, easing: "linear" });
    } else if (lastKept) {
      lastKept.x = lastX;
    }
    return keyframes;
  };

  let keyframes = decimate(minChangePct);
  for (const threshold of [3, 5, 8, 12, 20, 35, 50]) {
    if (keyframes.length <= FACE_TRACK_MAX_KEYFRAMES) break;
    keyframes = decimate(threshold);
  }
  return keyframes;
}
