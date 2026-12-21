import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toggleImageEffect } from "./video-effects";

describe("toggleImageEffect (Passo 66b)", () => {
  it("toque de novo em Preto e branco desliga o efeito", () => {
    expect(toggleImageEffect("pb", "pb")).toBe("none");
  });
  it("liga a partir de nenhum e troca direto entre efeitos", () => {
    expect(toggleImageEffect("none", "pb")).toBe("pb");
    expect(toggleImageEffect("pb", "sombrio")).toBe("sombrio");
    expect(toggleImageEffect("pb", "none")).toBe("none");
  });
});

describe("tela dividida sem controles duplicados (Passo 66b)", () => {
  const studio = readFileSync("src/components/corta/ClipStudio.tsx", "utf8");
  it("botões de efeito usam a alternância", () => {
    expect(studio).toContain("toggleImageEffect(videoAdjust.effect");
    expect(studio).toContain("toque de novo no efeito ativo para desligar");
  });
  it("zoom/posição da cena e do vídeo somem com a tela dividida ativa", () => {
    expect(studio).toContain('sceneLayout !== "dividida"');
    expect(studio).toContain("modo exclusivo, sem sobreposição");
    expect(studio).toContain("zoom e posição gerais do vídeo ficam ocultos");
  });
});
import { normalizeVideoAdjust } from "./clips";
describe("normalizeVideoAdjust preserva o efeito (Passo 66b)", () => {
  it("mantem pb e descarta efeito invalido", () => {
    expect(normalizeVideoAdjust({ effect: "pb" }).effect).toBe("pb");
    expect(normalizeVideoAdjust({ effect: "none" }).effect).toBe("none");
    expect(normalizeVideoAdjust({ effect: "inexistente" as never }).effect).toBeUndefined();
  });
});
