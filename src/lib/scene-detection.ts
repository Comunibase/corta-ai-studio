export type SceneFrame = { index: number; time: number; blob: Blob };
export type SceneChange = { index: number; time: number; score: number };

export function calculateFrameDifference(left: Uint8ClampedArray, right: Uint8ClampedArray): number {
  if (left.length === 0 || left.length !== right.length || left.length % 4 !== 0) {
    throw new TypeError("Os quadros precisam ter dimensões RGBA iguais e válidas.");
  }
  let difference = 0;
  const pixels = left.length / 4;
  for (let offset = 0; offset < left.length; offset += 4) {
    difference += Math.abs((left[offset] ?? 0) - (right[offset] ?? 0));
    difference += Math.abs((left[offset + 1] ?? 0) - (right[offset + 1] ?? 0));
    difference += Math.abs((left[offset + 2] ?? 0) - (right[offset + 2] ?? 0));
  }
  return difference / (pixels * 3 * 255);
}

export function selectSceneChanges(
  candidates: SceneChange[],
  threshold = 0.22,
  minimumGapSeconds = 1.5,
): SceneChange[] {
  if (!Number.isFinite(threshold) || threshold <= 0 || threshold > 1 ||
      !Number.isFinite(minimumGapSeconds) || minimumGapSeconds < 0) {
    throw new RangeError("Parâmetros de detecção de cena inválidos.");
  }
  const valid = candidates.filter((item) =>
    Number.isInteger(item.index) && item.index >= 0 &&
    Number.isFinite(item.time) && item.time >= 0 &&
    Number.isFinite(item.score) && item.score >= threshold && item.score <= 1
  ).sort((a, b) => a.time - b.time);
  const selected: SceneChange[] = [];
  for (const candidate of valid) {
    const previous = selected[selected.length - 1];
    if (!previous || candidate.time - previous.time >= minimumGapSeconds) {
      selected.push(candidate);
    } else if (candidate.score > previous.score) {
      selected[selected.length - 1] = candidate;
    }
  }
  return selected;
}

/**
 * Detects likely hard scene changes from already-captured local frames.
 * This is a lightweight visual heuristic, not AI understanding or face tracking.
 */
export async function detectSceneChanges(
  frames: SceneFrame[],
  options: { threshold?: number; minimumGapSeconds?: number; signal?: AbortSignal; onProgress?: (completed: number, total: number) => void } = {},
): Promise<SceneChange[]> {
  const { threshold = 0.22, minimumGapSeconds = 1.5, signal, onProgress } = options;
  if (frames.length < 2) return [];
  if (frames.length > 180) throw new RangeError("A detecção aceita no máximo 180 quadros.");
  if (typeof createImageBitmap !== "function") throw new Error("Este navegador não oferece suporte à leitura local dos quadros.");
  const canvas = document.createElement("canvas");
  canvas.width = 48;
  canvas.height = 27;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Não foi possível preparar a análise visual.");
  const candidates: SceneChange[] = [];
  let previous: Uint8ClampedArray | null = null;
  try {
    for (let frameIndex = 0; frameIndex < frames.length; frameIndex++) {
      const frame = frames[frameIndex];
      if (!frame) throw new TypeError("Quadro de cena ausente.");
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const bitmap = await createImageBitmap(frame.blob);
      try {
        context.clearRect(0, 0, canvas.width, canvas.height);
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const current = context.getImageData(0, 0, canvas.width, canvas.height).data;
        if (previous) {
          const score = calculateFrameDifference(previous, current);
          candidates.push({ index: frame.index, time: frame.time, score });
        }
        previous = new Uint8ClampedArray(current);
        onProgress?.(frameIndex + 1, frames.length);
      } finally {
        bitmap.close();
      }
    }
    return selectSceneChanges(candidates, threshold, minimumGapSeconds);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
