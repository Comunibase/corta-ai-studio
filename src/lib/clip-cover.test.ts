import { describe, expect, test } from "bun:test";
import {
  COVER_HEIGHT,
  COVER_SAFE_ZONE,
  COVER_WIDTH,
  candidateFrameTimes,
  coverCropRect,
  coverFileName,
  coverGeometry,
  defaultCoverText,
  loadSavedCover,
  saveSavedCover,
  wrapCoverText,
} from "./clip-cover";

describe("wrapCoverText", () => {
  test("quebra em linhas curtas sem perder palavras", () => {
    expect(wrapCoverText("Você não vai acreditar nisso aqui", 14)).toEqual([
      "Você não vai",
      "acreditar",
      "nisso aqui",
    ]);
  });

  test("parte palavra maior que a linha", () => {
    expect(wrapCoverText("supercalifragilistico", 10)).toEqual(["supercalif", "ragilistic", "o"]);
  });

  test("limita as linhas com reticências", () => {
    const lines = wrapCoverText("um dois três quatro cinco seis sete oito nove dez", 8, 3);
    expect(lines).toHaveLength(3);
    expect(lines[2].endsWith("…")).toBe(true);
  });

  test("texto vazio ou só espaços não gera linha", () => {
    expect(wrapCoverText("   ")).toEqual([]);
  });
});

describe("coverGeometry", () => {
  test("capa é 1080×1920 (9:16)", () => {
    expect(COVER_WIDTH).toBe(1080);
    expect(COVER_HEIGHT).toBe(1920);
  });

  test("todos os modelos ficam dentro da zona segura", () => {
    for (const template of ["baixo", "topo", "faixa"] as const) {
      for (const lineCount of [1, 2, 3, 4]) {
        const geo = coverGeometry(template, lineCount);
        expect(geo.x).toBeGreaterThanOrEqual(COVER_SAFE_ZONE.x);
        expect(geo.x + geo.width).toBeLessThanOrEqual(COVER_SAFE_ZONE.x + COVER_SAFE_ZONE.width);
        expect(geo.y).toBeGreaterThanOrEqual(COVER_SAFE_ZONE.y);
        expect(geo.y + geo.height).toBeLessThanOrEqual(COVER_SAFE_ZONE.y + COVER_SAFE_ZONE.height);
      }
    }
  });

  test("topo começa na zona segura e baixo termina nela", () => {
    expect(coverGeometry("topo", 2).y).toBe(COVER_SAFE_ZONE.y);
    const baixo = coverGeometry("baixo", 2);
    expect(baixo.y + baixo.height).toBe(COVER_SAFE_ZONE.y + COVER_SAFE_ZONE.height);
  });

  test("faixa tem banda atrás do texto", () => {
    const geo = coverGeometry("faixa", 2);
    expect(geo.bandY).not.toBeNull();
    expect(geo.bandHeight).toBeGreaterThan(geo.height);
    expect(coverGeometry("baixo", 2).bandY).toBeNull();
  });
});

describe("candidateFrameTimes", () => {
  test("espalha candidatos dentro do corte", () => {
    const times = candidateFrameTimes(10, 40);
    expect(times).toHaveLength(4);
    for (const time of times) {
      expect(time).toBeGreaterThan(10);
      expect(time).toBeLessThan(40);
    }
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });

  test("corte inválido ou vazio devolve o início", () => {
    expect(candidateFrameTimes(5, 5)).toEqual([5]);
    expect(candidateFrameTimes(-3, 0)).toEqual([0]);
  });

  test("não repete tempos em corte curtíssimo", () => {
    const times = candidateFrameTimes(0, 0.1);
    expect(new Set(times).size).toBe(times.length);
  });
});

describe("coverFileName", () => {
  test("usa o nome do corte sem acento nem símbolo", () => {
    expect(coverFileName("Ação & Reação: parte 2!", "png")).toBe("acao-reacao-parte-2-capa.png");
    expect(coverFileName("Meu corte", "jpg")).toBe("meu-corte-capa.jpg");
  });

  test("título vazio cai para corte", () => {
    expect(coverFileName("   ", "png")).toBe("corte-capa.png");
  });
});

describe("coverCropRect e defaultCoverText", () => {
  test("recorta o centro de quadro paisagem para 9:16", () => {
    const crop = coverCropRect(1920, 1080);
    expect(crop.sh).toBe(1080);
    expect(crop.sw).toBe(608);
    expect(crop.sx).toBe(656);
  });

  test("prefere o gancho, depois o título", () => {
    expect(defaultCoverText("Gancho", "Título")).toBe("Gancho");
    expect(defaultCoverText("", "Título")).toBe("Título");
    expect(defaultCoverText(null, null)).toBe("Assista até o fim");
  });
});

describe("capa salva no projeto local", () => {
  test("salva e reabre as escolhas", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    const cover = {
      text: "Olha isso",
      template: "faixa" as const,
      accent: "ciano" as const,
      darken: false,
      frameTime: 12.5,
      imageDataUrl: "data:image/jpeg;base64,abc",
      savedAt: "2026-12-12T00:00:00.000Z",
    };
    expect(saveSavedCover("clip-1", cover, storage)).toBe(true);
    expect(loadSavedCover("clip-1", storage)).toEqual(cover);
    expect(loadSavedCover("outro", storage)).toBeNull();
  });

  test("ignora registro corrompido sem quebrar", () => {
    const storage = { getItem: () => "{quebrado", setItem: () => undefined };
    expect(loadSavedCover("clip-1", storage)).toBeNull();
  });
});
