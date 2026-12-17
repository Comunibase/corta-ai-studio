import { describe, expect, it } from "vitest";

import {
  estimateFaceTrackingSamples,
  getInferenceSize,
  planFaceTrackingSamples,
  visibleFractionForFocus,
} from "./face-tracking-run";

// Estes testes NÃO tocam em vídeo nem em inferência: o jsdom não
// decodifica vídeo (sem `seeked` real) e não roda WASM. O que é testado
// aqui é a superfície pura de `face-tracking-run.ts` — a fórmula da
// fração visível, o plano de amostragem e o tamanho do quadro de
// inferência. `trackFacesInClip` (amostragem + detecção) só é verificado
// na homologação manual (Passo 7), com vídeo real no preview.
// Importar o módulo no jsdom é seguro: ele só usa DOM dentro de
// `trackFacesInClip`, e `face-detection.ts` não tem import estático de
// `onnxruntime-web`.

describe("visibleFractionForFocus", () => {
  it("matches the export math for a 16:9 video into a 9:16 output", () => {
    // export-clip.ts: scale = max(W/vw, H/vh) = max(720/1920, 1280/1080)
    // = 1,185; dw = 1920 * 1,185 = 2275,6; fração visível = W/dw =
    // 720/2275,6 = (720/1280) * (1080/1920) = 0,31640625.
    expect(visibleFractionForFocus(1920, 1080)).toBeCloseTo(0.3164, 4);
    expect(visibleFractionForFocus(1920, 1080, 1080, 1920)).toBeCloseTo(0.3164, 4);
  });

  it("returns 1 when the video is already vertical (nothing to crop)", () => {
    expect(visibleFractionForFocus(720, 1280)).toBeCloseTo(1, 5);
    expect(visibleFractionForFocus(1080, 1920)).toBeCloseTo(1, 5);
  });

  it("scales with the video aspect ratio", () => {
    // Vídeo quadrado: (9/16) * (1080/1080) = 0,5625.
    expect(visibleFractionForFocus(1080, 1080)).toBeCloseTo(0.5625, 4);
    // Vídeo 4:3: (9/16) * (1080/1440) = 0,421875.
    expect(visibleFractionForFocus(1440, 1080)).toBeCloseTo(0.4219, 4);
  });

  it("returns 1 for a horizontal output of a 16:9 video", () => {
    // Saída 1280x720 de um vídeo 1920x1080: (1280/720) * (1080/1920) = 1.
    expect(visibleFractionForFocus(1920, 1080, 1280, 720)).toBeCloseTo(1, 5);
  });

  it("never exceeds 1, even for very narrow videos", () => {
    expect(visibleFractionForFocus(100, 1000)).toBeLessThanOrEqual(1);
    expect(visibleFractionForFocus(100, 1000)).toBeCloseTo(1, 5);
  });

  it("rejects invalid dimensions", () => {
    expect(() => visibleFractionForFocus(0, 1080)).toThrow(TypeError);
    expect(() => visibleFractionForFocus(1920, -1)).toThrow(TypeError);
    expect(() => visibleFractionForFocus(1920, 1080, 0, 1280)).toThrow(TypeError);
    expect(() => visibleFractionForFocus(1920, 1080, 720, Number.NaN)).toThrow(TypeError);
  });
});

describe("getInferenceSize", () => {
  it("scales a landscape video down to the inference width, keeping aspect ratio", () => {
    // 1920x1080 a 320 px de largura: 320x180.
    expect(getInferenceSize(1920, 1080, 320)).toEqual({ width: 320, height: 180 });
  });

  it("does not upscale a video narrower than the inference width", () => {
    expect(getInferenceSize(200, 100, 320)).toEqual({ width: 200, height: 100 });
  });

  it("rounds to whole pixels", () => {
    // 1000x333 a 320 px: altura 333 * 0,32 = 106,56 -> 107.
    expect(getInferenceSize(1000, 333, 320)).toEqual({ width: 320, height: 107 });
  });

  it("rejects invalid dimensions", () => {
    expect(() => getInferenceSize(0, 1080, 320)).toThrow(TypeError);
    expect(() => getInferenceSize(1920, 1080, 0)).toThrow(TypeError);
  });
});

describe("planFaceTrackingSamples", () => {
  it("samples every step from start to end inclusive", () => {
    // 0 a 10 s, passo 0,5: 21 instantes (0; 0,5; ...; 10).
    const times = planFaceTrackingSamples(0, 10, 0.5);
    expect(times).toHaveLength(21);
    expect(times[0]!).toBe(0);
    expect(times[times.length - 1]!).toBe(10);
    expect(times[1]!).toBeCloseTo(0.5);
  });

  it("always includes the exact end, even off the step grid", () => {
    // 10 a 55,3 s, passo 0,5: 10; 10,5; ...; 55,0 e o final 55,3.
    const times = planFaceTrackingSamples(10, 55.3, 0.5);
    expect(times[0]!).toBe(10);
    expect(times[times.length - 1]!).toBe(55.3);
    expect(times).toHaveLength(92);
    for (let index = 1; index < times.length; index++) {
      expect(times[index]!).toBeGreaterThan(times[index - 1]!);
    }
    expect(new Set(times).size).toBe(times.length);
  });

  it("returns only start and end when the step is longer than the clip", () => {
    expect(planFaceTrackingSamples(0, 10, 30)).toEqual([0, 10]);
  });

  it("rejects an invalid interval or step", () => {
    expect(() => planFaceTrackingSamples(10, 10, 0.5)).toThrow(TypeError);
    expect(() => planFaceTrackingSamples(10, 5, 0.5)).toThrow(TypeError);
    expect(() => planFaceTrackingSamples(0, 10, 0)).toThrow(TypeError);
    expect(() => planFaceTrackingSamples(0, 10, -1)).toThrow(TypeError);
  });
});

describe("estimateFaceTrackingSamples", () => {
  it("matches the planned sample count", () => {
    // Corte de 90 s a 0,5 s: 181 amostras; no modo leve (1 s): 91.
    expect(estimateFaceTrackingSamples(0, 90, 0.5)).toBe(181);
    expect(estimateFaceTrackingSamples(0, 90, 1)).toBe(91);
    expect(estimateFaceTrackingSamples(0, 10, 0.5)).toBe(21);
  });
});
