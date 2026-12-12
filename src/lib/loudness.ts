import { normalizationGain, rmsFromSamples, TARGET_RMS } from "./compilation";

/**
 * Normalização de volume do export (Premium).
 *
 * Alvo aproximado de -14 LUFS, o padrão das plataformas: reaproveita o
 * TARGET_RMS do Compilado (0,18, cerca de -15 dBFS de RMS) em vez de
 * duplicar a medição. O ganho é o mesmo normalizationGain do Compilado
 * (limitado entre 0,25 e 4), com um teto de pico adicional para o áudio
 * final não estourar.
 */
export const LOUDNESS_TARGET_RMS = TARGET_RMS;

/** Teto de pico seguro: -1 dBFS, para não clipar depois da codificação. */
export const LOUDNESS_PEAK_CEILING = 0.891;

/** Abaixo disto o corte é tratado como silêncio e não recebe ganho. */
export const LOUDNESS_SILENCE_RMS = 0.001;

export type LoudnessMeasurement = {
  rms: number;
  peak: number;
  sampleCount: number;
};

export type LoudnessResult = {
  /** Ganho final a aplicar na mistura (1 = sem ajuste). */
  gain: number;
  status: "adjusted" | "silence" | "no-audio";
  /** Verdadeiro quando o teto de pico segurou o ganho abaixo do alvo. */
  limitedByPeak: boolean;
  measurement: LoudnessMeasurement;
};

/** Pico absoluto das amostras (0 quando não há amostras válidas). */
export function peakFromSamples(samples: ArrayLike<number>): number {
  let peak = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const value = Math.abs(samples[index] ?? 0);
    if (Number.isFinite(value) && value > peak) peak = value;
  }
  return peak;
}

/**
 * Mede RMS e pico de todos os canais juntos, reaproveitando o
 * rmsFromSamples do Compilado por canal e ponderando pelo tamanho.
 */
export function measureLoudness(
  channels: readonly ArrayLike<number>[],
): LoudnessMeasurement {
  let sampleCount = 0;
  let weightedSquares = 0;
  let peak = 0;
  for (const channel of channels) {
    if (channel.length === 0) continue;
    const rms = rmsFromSamples(channel);
    weightedSquares += rms * rms * channel.length;
    sampleCount += channel.length;
    peak = Math.max(peak, peakFromSamples(channel));
  }
  return {
    rms: sampleCount === 0 ? 0 : Math.sqrt(weightedSquares / sampleCount),
    peak,
    sampleCount,
  };
}

/**
 * Ganho para levar a medição ao alvo, limitado pelo teto de pico.
 * Sem áudio ou em silêncio total o ganho é 1: exporta como hoje.
 */
export function loudnessGain(measurement: LoudnessMeasurement): LoudnessResult {
  const { rms, peak, sampleCount } = measurement;
  if (sampleCount === 0 || !Number.isFinite(rms) || !Number.isFinite(peak)) {
    return { gain: 1, status: "no-audio", limitedByPeak: false, measurement };
  }
  if (rms <= LOUDNESS_SILENCE_RMS || peak <= LOUDNESS_SILENCE_RMS) {
    return { gain: 1, status: "silence", limitedByPeak: false, measurement };
  }
  const targetGain = normalizationGain(rms, LOUDNESS_TARGET_RMS);
  const peakGain = LOUDNESS_PEAK_CEILING / peak;
  const gain = Math.min(targetGain, peakGain);
  return {
    gain,
    status: "adjusted",
    limitedByPeak: peakGain < targetGain,
    measurement,
  };
}

/** Rótulo em português do nível medido, para a prévia/aviso. */
export function describeLoudness(
  measurement: LoudnessMeasurement,
): "sem áudio" | "baixo" | "adequado" | "alto" {
  if (measurement.sampleCount === 0 || measurement.rms <= LOUDNESS_SILENCE_RMS) {
    return "sem áudio";
  }
  if (measurement.rms < LOUDNESS_TARGET_RMS / 1.5) return "baixo";
  if (measurement.rms > LOUDNESS_TARGET_RMS * 1.5) return "alto";
  return "adequado";
}
