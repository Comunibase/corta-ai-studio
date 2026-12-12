import { describe, expect, it } from "vitest";
import {
  describeLoudness,
  loudnessGain,
  measureLoudness,
  peakFromSamples,
  LOUDNESS_PEAK_CEILING,
  LOUDNESS_TARGET_RMS,
} from "./loudness";

describe("medição de volume", () => {
  it("mede RMS e pico de todos os canais", () => {
    const measurement = measureLoudness([
      new Float32Array([0.5, -0.5, 0.5, -0.5]),
      new Float32Array([0, 0, 0, 0]),
    ]);
    expect(measurement.sampleCount).toBe(8);
    expect(measurement.peak).toBeCloseTo(0.5);
    expect(measurement.rms).toBeCloseTo(Math.sqrt(0.125));
  });

  it("sem canais ou canais vazios mede zero", () => {
    expect(measureLoudness([])).toEqual({ rms: 0, peak: 0, sampleCount: 0 });
    expect(measureLoudness([new Float32Array(0)])).toEqual({
      rms: 0,
      peak: 0,
      sampleCount: 0,
    });
  });

  it("pico ignora amostras não finitas", () => {
    expect(peakFromSamples([0.1, Number.NaN, -0.3])).toBeCloseTo(0.3);
    expect(peakFromSamples([])).toBe(0);
  });
});

describe("ganho de normalização", () => {
  it("sobe o volume baixo até o alvo das plataformas", () => {
    const result = loudnessGain({ rms: 0.09, peak: 0.2, sampleCount: 100 });
    expect(result.status).toBe("adjusted");
    expect(result.limitedByPeak).toBe(false);
    expect(result.gain).toBeCloseTo(2);
    expect(0.09 * result.gain).toBeCloseTo(LOUDNESS_TARGET_RMS);
  });

  it("abaixa o volume alto até o alvo", () => {
    const result = loudnessGain({ rms: 0.36, peak: 0.5, sampleCount: 100 });
    expect(result.gain).toBeCloseTo(0.5);
    expect(result.limitedByPeak).toBe(false);
  });

  it("no alvo, o ganho fica em 1", () => {
    const result = loudnessGain({
      rms: LOUDNESS_TARGET_RMS,
      peak: 0.4,
      sampleCount: 100,
    });
    expect(result.gain).toBeCloseTo(1);
  });

  it("o teto de pico segura o ganho para não estourar", () => {
    const result = loudnessGain({ rms: 0.09, peak: 0.8, sampleCount: 100 });
    expect(result.limitedByPeak).toBe(true);
    expect(result.gain).toBeCloseTo(LOUDNESS_PEAK_CEILING / 0.8);
    expect(0.8 * result.gain).toBeCloseTo(LOUDNESS_PEAK_CEILING);
  });

  it("pico já acima do teto é trazido para baixo dele", () => {
    const result = loudnessGain({ rms: 0.18, peak: 1.5, sampleCount: 100 });
    expect(result.limitedByPeak).toBe(true);
    expect(1.5 * result.gain).toBeCloseTo(LOUDNESS_PEAK_CEILING);
  });

  it("respeita o ganho máximo do Compilado", () => {
    const result = loudnessGain({ rms: 0.01, peak: 0.02, sampleCount: 100 });
    expect(result.gain).toBe(4);
  });

  it("respeita o ganho mínimo do Compilado", () => {
    const result = loudnessGain({ rms: 0.9, peak: 0.95, sampleCount: 100 });
    expect(result.gain).toBe(0.25);
  });

  it("silêncio total não recebe ganho", () => {
    const result = loudnessGain(measureLoudness([new Float32Array(100)]));
    expect(result.status).toBe("silence");
    expect(result.gain).toBe(1);
  });

  it("sem áudio não recebe ganho", () => {
    const result = loudnessGain(measureLoudness([]));
    expect(result.status).toBe("no-audio");
    expect(result.gain).toBe(1);
  });

  it("medição inválida não recebe ganho", () => {
    const result = loudnessGain({ rms: Number.NaN, peak: 0.5, sampleCount: 10 });
    expect(result.status).toBe("no-audio");
    expect(result.gain).toBe(1);
  });
});

describe("rótulo do nível medido", () => {
  it("classifica baixo, adequado, alto e sem áudio", () => {
    expect(describeLoudness({ rms: 0.05, peak: 0.1, sampleCount: 10 })).toBe(
      "baixo",
    );
    expect(describeLoudness({ rms: 0.18, peak: 0.4, sampleCount: 10 })).toBe(
      "adequado",
    );
    expect(describeLoudness({ rms: 0.4, peak: 0.9, sampleCount: 10 })).toBe(
      "alto",
    );
    expect(describeLoudness({ rms: 0, peak: 0, sampleCount: 0 })).toBe(
      "sem áudio",
    );
  });
});
