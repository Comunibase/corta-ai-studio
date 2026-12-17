import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectFilterCss, effectOverlayCss, IMAGE_EFFECTS } from "./video-effects";
const studio = readFileSync("src/components/corta/ClipStudio.tsx", "utf8");
const css = readFileSync("src/styles.css", "utf8");
const exp = readFileSync("src/lib/export-clip.ts", "utf8");
describe("Passo 62 celular simples", () => {
  it("ordena secoes do celular", () => {
    const ordem = ["formato", "modo", "cena", "enquadrar", "ajustes", "transcricao", "mais-opcoes"].map((n) => studio.indexOf('data-mobile-section="' + n + '"'));
    expect(ordem.every((i) => i >= 0)).toBe(true);
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem);
  });
  it("formato, legendas automaticas e mais opcoes funcionais", () => {
    expect(studio).toContain("onClick={() => setOrientation(value)}");
    expect(studio).toContain("Legendas automáticas");
    expect(studio).toContain("Palavra por palavra");
    expect(studio).toContain(">Mais opções</summary>");
    expect(studio).toContain('data-mobile-hide="enquadramento-duplicado"');
  });
  it("efeitos de imagem e do gancho tem filtro e overlay", () => {
    expect(IMAGE_EFFECTS.map((e) => e.value)).toContain("pb");
    expect(effectFilterCss("pb")).toContain("grayscale(1)");
    expect(effectFilterCss("sombrio")).toContain("brightness");
    expect(effectOverlayCss("vinheta")).toContain("radial-gradient");
    expect(studio).toContain("Efeito do gancho");
    expect(exp).toContain("hookEffect");
    expect(exp).toContain("drawEffectOverlay");
  });
  it("desktop mantem tudo e celular tem alvos grandes", () => {
    expect(css).toContain("@media (max-width: 767px)");
    expect(css).toContain(".mobile-more-options:not([open]) > *:not(summary) { display: block; }");
    expect(css).toContain('[data-mobile-video="simples"] button { min-height: 2.75rem; }');
  });
});
