/**
 * Browser-side visual sampling schedule.
 *
 * This module plans frame timestamps only; it does not download, persist, or
 * transmit video. A provider adapter may later capture these frames from a
 * user-selected local File or use an authorized native video input.
 */
export const MAX_VISUAL_SAMPLES = 180;
export const MAX_VIDEO_SECONDS = 30 * 60;

export type VisualSamplePoint = {
  index: number;
  time: number;
};

/**
 * Create a bounded, deterministic first-pass sampling schedule.
 * Short videos are sampled at up to 1 FPS; long videos are sampled more
 * sparsely so a 30-minute source never creates more than 180 samples.
 */
export function planVisualSamples(
  duration: number,
  maxSamples = MAX_VISUAL_SAMPLES,
): VisualSamplePoint[] {
  if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_VIDEO_SECONDS) {
    throw new RangeError("Duração do vídeo inválida para amostragem visual.");
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 1 || maxSamples > MAX_VISUAL_SAMPLES) {
    throw new RangeError(`A quantidade de amostras deve estar entre 1 e ${MAX_VISUAL_SAMPLES}.`);
  }

  const count = Math.min(maxSamples, Math.max(1, Math.ceil(duration)));
  const interval = duration / count;

  return Array.from({ length: count }, (_, index) => ({
    index,
    time: Math.round(index * interval * 1000) / 1000,
  }));
}

/** Return the bounded sampling interval in seconds for UI estimates and logs. */
export function getVisualSamplingInterval(duration: number, maxSamples = MAX_VISUAL_SAMPLES): number {
  const points = planVisualSamples(duration, maxSamples);
  const first = points[0];
  const second = points[1];
  return first && second ? second.time - first.time : duration;
}
