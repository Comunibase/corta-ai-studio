import { describe, expect, it } from "vitest";

import {
  CAPTION_PRESET_IDS,
  CAPTION_PRESETS,
  LEGACY_CAPTION_PRESET_ALIASES,
  captionCssForPreset,
  captionPresetStyle,
  legacyCaptionFontFamily,
  legacyCaptionPresetId,
  resolveCaptionFontFamily,
  resolveCaptionPresetId,
} from "./caption-presets";
import { DEFAULT_CAPTION_STYLE } from "./clips";

describe("caption presets", () => {
  it("lists the 10 new presets in order", () => {
    expect(CAPTION_PRESET_IDS).toEqual([
      "classica",
      "amarela",
      "caixa-preta",
      "pilula",
      "neon",
      "impacto",
      "viral",
      "pilula-rosa",
      "quadrinho",
      "elegante",
      "fina",
    ]);
  });

  it("defines the 10 presets with the expected style values", () => {
    expect(CAPTION_PRESETS.classica).toMatchObject({
      id: "classica",
      label: "Clássica",
      fontFamily: "Montserrat",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#FFE600",
      drawType: "outline",
      baseSize: 84,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.amarela).toMatchObject({
      id: "amarela",
      label: "Amarela",
      fontFamily: "Montserrat",
      fontWeight: 800,
      color: "#FFFF00",
      highlightColor: "#FFFFFF",
      drawType: "outline",
      baseSize: 84,
      uppercase: true,
    });
    expect(CAPTION_PRESETS["caixa-preta"]).toMatchObject({
      id: "caixa-preta",
      label: "Caixa Preta",
      fontFamily: "Montserrat",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#FFE600",
      drawType: "box",
      backgroundColor: "#000000",
      baseSize: 74,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.pilula).toMatchObject({
      id: "pilula",
      label: "Pílula",
      fontFamily: "Archivo Black",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#FFE600",
      drawType: "pill",
      backgroundColor: "#000000",
      baseSize: 78,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.neon).toMatchObject({
      id: "neon",
      label: "Neon",
      fontFamily: "Oswald",
      fontWeight: 700,
      color: "#FFFFFF",
      highlightColor: "#39FF8A",
      drawType: "neon",
      baseSize: 90,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.impacto).toMatchObject({
      id: "impacto",
      label: "Impacto",
      fontFamily: "Anton",
      fontWeight: 400,
      color: "#FFE600",
      highlightColor: "#FFFFFF",
      drawType: "outline",
      outlineWeight: "thick",
      baseSize: 96,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.viral).toMatchObject({
      id: "viral",
      label: "Viral",
      fontFamily: "Montserrat",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#00E676",
      drawType: "outline",
      baseSize: 88,
      uppercase: true,
    });
    expect(CAPTION_PRESETS["pilula-rosa"]).toMatchObject({
      id: "pilula-rosa",
      label: "Pílula Rosa",
      fontFamily: "Archivo Black",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#FF3D81",
      drawType: "pill",
      backgroundColor: "#FF3D81",
      baseSize: 78,
      uppercase: true,
    });
    expect(CAPTION_PRESETS.quadrinho).toMatchObject({
      id: "quadrinho",
      label: "Quadrinho",
      fontFamily: "Bangers",
      fontWeight: 400,
      color: "#FFFFFF",
      highlightColor: "#FFE600",
      drawType: "outline",
      baseSize: 92,
      uppercase: false,
    });
    expect(CAPTION_PRESETS.elegante).toMatchObject({
      id: "elegante",
      label: "Elegante",
      fontFamily: "Playfair Display",
      fontWeight: 700,
      color: "#FFFFFF",
      highlightColor: "#FFD27A",
      drawType: "outline",
      outlineWeight: "thin",
      baseSize: 76,
      uppercase: false,
    });
    expect(CAPTION_PRESETS.fina).toMatchObject({
      id: "fina",
      label: "Fina",
      fontFamily: "Poppins",
      fontWeight: 800,
      color: "#FFFFFF",
      highlightColor: "#FFE600",
      drawType: "outline",
      outlineWeight: "light",
      baseSize: 76,
      uppercase: false,
    });
  });

  it("maps the legacy preset ids to the new presets", () => {
    expect(LEGACY_CAPTION_PRESET_ALIASES).toEqual({
      creator: "caixa-preta",
      classic: "classica",
      minimal: "fina",
    });
    expect(resolveCaptionPresetId("creator")).toBe("caixa-preta");
    expect(resolveCaptionPresetId("classic")).toBe("classica");
    expect(resolveCaptionPresetId("minimal")).toBe("fina");
    expect(resolveCaptionPresetId("neon")).toBe("neon");
    expect(resolveCaptionPresetId("rainbow")).toBe("classica");
    expect(resolveCaptionPresetId("")).toBe("classica");
  });

  it("returns the preset style with a safe fallback to classica", () => {
    expect(captionPresetStyle("impacto")).toMatchObject({
      id: "impacto",
      fontFamily: "Anton",
      color: "#FFE600",
      highlightColor: "#FFFFFF",
    });
    expect(captionPresetStyle("elegante").fontFamily).toBe("Playfair Display");
    expect(captionPresetStyle("creator").id).toBe("caixa-preta");
    expect(captionPresetStyle("desconhecido").id).toBe("classica");
  });

  it("resolves legacy font families to Google fonts", () => {
    expect(resolveCaptionFontFamily("system")).toBe("Inter");
    expect(resolveCaptionFontFamily("sans")).toBe("Inter");
    expect(resolveCaptionFontFamily("serif")).toBe("Playfair Display");
    expect(resolveCaptionFontFamily("Montserrat")).toBe("Montserrat");
  });

  it("returns the legacy preset id and font family for the current tab", () => {
    expect(legacyCaptionPresetId("caixa-preta")).toBe("creator");
    expect(legacyCaptionPresetId("classica")).toBe("classic");
    expect(legacyCaptionPresetId("fina")).toBe("minimal");
    expect(legacyCaptionPresetId("neon")).toBe("neon");
    expect(legacyCaptionFontFamily("Inter")).toBe("system");
    expect(legacyCaptionFontFamily("Playfair Display")).toBe("serif");
    expect(legacyCaptionFontFamily("Montserrat")).toBe("Montserrat");
  });

  it("builds the DOM preview CSS for the presets", () => {
    const classica = captionCssForPreset({
      ...DEFAULT_CAPTION_STYLE,
      preset: "classica",
    });
    expect(classica.fontFamily ?? "").toContain("Montserrat");
    expect(classica.fontWeight).toBe(800);
    expect(classica.textTransform).toBe("uppercase");
    expect(classica.textShadow ?? "").toContain("#000");
    expect(classica.backgroundColor).toBeUndefined();

    const pilulaRosa = captionCssForPreset({
      ...DEFAULT_CAPTION_STYLE,
      preset: "pilula-rosa",
    });
    expect(pilulaRosa.backgroundColor).toBe("#FF3D81");
    expect(pilulaRosa.borderRadius).toBe("999px");
    expect(pilulaRosa.textShadow).toBeUndefined();

    const caixaPreta = captionCssForPreset({
      ...DEFAULT_CAPTION_STYLE,
      preset: "caixa-preta",
    });
    expect(caixaPreta.backgroundColor).toBe("#000000");
    expect(caixaPreta.borderRadius).toBe("12px");

    const quadrinho = captionCssForPreset({
      ...DEFAULT_CAPTION_STYLE,
      preset: "quadrinho",
    });
    expect(quadrinho.textTransform).toBe("none");

    const neon = captionCssForPreset({
      ...DEFAULT_CAPTION_STYLE,
      preset: "neon",
    });
    expect(neon.textShadow ?? "").toContain("#39FF8A");
  });
});
