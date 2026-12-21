import { describe, expect, it } from "vitest";
import { applyAdjustToAllScenes, buildScenes, clampSpeed, copySceneAdjust, effectiveVideoAdjust, imageFilterCss, normalizeScenes, sceneAtTime, splitScene, updateSceneAdjust } from "./scene-adjust";
import { DEFAULT_VIDEO_ADJUST, normalizeVideoAdjust } from "./clips";
const base = { zoom: 1.2, offsetX: 0.1, offsetY: -0.1 };
describe("cenas do corte", () => {
  it("monta cenas a partir de limites detectados e ignora limites colados", () => {
    const scenes = buildScenes(10, 30, [25, 15, 15.2, 9, 31], base);
    expect(scenes.map((s) => [s.start, s.end])).toEqual([[10, 15], [15, 25], [25, 30]]);
    expect(scenes[0]!.zoom).toBe(1.2);
  });
  it("nunca gera cena com duração zero ou menor que 1s (passo 58)", () => { const scenes = buildScenes(0, 12, [0.5, 1, 1.5, 2, 2.5, 3, 3.5, 11.5], base); expect(scenes.every((s) => s.end - s.start >= 1)).toBe(true); expect(sceneAtTime(scenes, 2.2)?.start).toBeLessThanOrEqual(2.2); }); it("projeto antigo sem cenas abre com uma cena do corte inteiro", () => {
    expect(normalizeScenes(undefined, 5, 20, base)).toHaveLength(1);
    expect(normalizeScenes("lixo", 5, 20, base)[0]!).toMatchObject({ start: 5, end: 20 });
  });
  it("divide manualmente, copia e aplica ajuste a todas", () => {
    let scenes = buildScenes(0, 20, [], base);
    scenes = splitScene(scenes, scenes[0]!.id, 8);
    expect(scenes).toHaveLength(2);
    scenes = updateSceneAdjust(scenes, scenes[0]!.id, { zoom: 2, offsetX: -0.5 });
    scenes = copySceneAdjust(scenes, scenes[0]!.id, scenes[1]!.id);
    expect(scenes[1]).toMatchObject({ zoom: 2, offsetX: -0.5 });
    scenes = applyAdjustToAllScenes(scenes, { zoom: 1.5, offsetX: 0.3, offsetY: 0 });
    expect(scenes.every((s) => s.zoom === 1.5 && s.offsetX === 0.3)).toBe(true);
    expect(sceneAtTime(scenes, 9)?.start).toBe(8);
  });
});
describe("imagem e velocidade", () => {
  it("normaliza valores antigos e limita os novos", () => {
    expect(normalizeVideoAdjust({ zoom: 1 })).toMatchObject({ brightness: 100, contrast: 100, saturation: 100, speed: 1 });
    expect(normalizeVideoAdjust({ brightness: 999, saturation: -5, speed: 9 })).toMatchObject({ brightness: 150, saturation: 0, speed: 2 });
    expect(clampSpeed(undefined)).toBe(1);
  });
  it("gera filtro CSS e ajuste efetivo da cena", () => {
    expect(imageFilterCss({ brightness: 150, contrast: 100, saturation: 0 })).toContain("saturate(0%)"); expect(imageFilterCss({ brightness: 100, contrast: 100, saturation: 100 })).toBe("");
    expect(imageFilterCss({ brightness: 110, contrast: 90, saturation: 120 })).toBe("brightness(110%) contrast(90%) saturate(120%)");
    const scene = buildScenes(0, 10, [], { zoom: 2, offsetX: 0.4, offsetY: 0 })[0];
    expect(effectiveVideoAdjust(DEFAULT_VIDEO_ADJUST, scene)).toMatchObject({ zoom: 2, offsetX: 0.4 });
  });
});
