import { describe, expect, it } from "vitest";

import {
  CAPTION_PRESET_IDS,
  CAPTION_PRESETS,
  LEGACY_CAPTION_PRESET_ALIASES,
  captionCssForPreset,
  captionPresetStyle,
  drawCaptionLine,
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

describe("drawCaptionLine", () => {
  type CtxCall = { kind: string; args: Array<string | number> };

  function createFakeCtx() {
    const calls: CtxCall[] = [];
    const ctx = {
      calls,
      textAlign: "start",
      textBaseline: "alphabetic",
      lineJoin: "miter",
      lineWidth: 1,
      font: "",
      fillStyle: "",
      strokeStyle: "",
      shadowColor: "",
      shadowBlur: 0,
      measureText: (text: string) => {
        calls.push({ kind: "measureText", args: [text] });
        return { width: text.length * 10 };
      },
      fillText: (text: string, x: number, y: number) => {
        calls.push({ kind: "fillText", args: [text, x, y] });
      },
      strokeText: (text: string, x: number, y: number) => {
        calls.push({ kind: "strokeText", args: [text, x, y] });
      },
      beginPath: () => {
        calls.push({ kind: "beginPath", args: [] });
      },
      roundRect: (x: number, y: number, w: number, h: number, r: number) => {
        calls.push({ kind: "roundRect", args: [x, y, w, h, r] });
      },
      fill: () => {
        calls.push({ kind: "fill", args: [] });
      },
    };
    let fillStyleValue = "";
    let strokeStyleValue = "";
    let shadowColorValue = "";
    let shadowBlurValue = 0;
    let textAlignValue = "start";
    Object.defineProperties(ctx, {
      fillStyle: {
        get: () => fillStyleValue,
        set: (value: string) => {
          fillStyleValue = value;
          calls.push({ kind: "fillStyle", args: [value] });
        },
      },
      strokeStyle: {
        get: () => strokeStyleValue,
        set: (value: string) => {
          strokeStyleValue = value;
          calls.push({ kind: "strokeStyle", args: [value] });
        },
      },
      shadowColor: {
        get: () => shadowColorValue,
        set: (value: string) => {
          shadowColorValue = value;
          calls.push({ kind: "shadowColor", args: [value] });
        },
      },
      shadowBlur: {
        get: () => shadowBlurValue,
        set: (value: number) => {
          shadowBlurValue = value;
          calls.push({ kind: "shadowBlur", args: [value] });
        },
      },
      textAlign: {
        get: () => textAlignValue,
        set: (value: string) => {
          textAlignValue = value;
          calls.push({ kind: "textAlign", args: [value] });
        },
      },
    });
    return ctx;
  }

  function callsOf(calls: CtxCall[], kind: string): CtxCall[] {
    return calls.filter((call) => call.kind === kind);
  }

  function firstCall(calls: CtxCall[], kind: string): CtxCall {
    const found = calls.find((call) => call.kind === kind);
    if (!found) throw new Error(`expected a ${kind} call`);
    return found;
  }

  function indexOfKind(
    calls: CtxCall[],
    kind: string,
    occurrence: number,
  ): number {
    let seen = -1;
    for (let i = 0; i < calls.length; i++) {
      if (calls[i]?.kind === kind) {
        seen += 1;
        if (seen === occurrence) return i;
      }
    }
    return -1;
  }

  function fillStyleBefore(
    calls: CtxCall[],
    index: number,
  ): string | undefined {
    for (let i = index - 1; i >= 0; i--) {
      if (calls[i]?.kind === "fillStyle") {
        return calls[i]?.args[0] as string;
      }
    }
    return undefined;
  }

  function draw(
    ctx: ReturnType<typeof createFakeCtx>,
    text: string,
    preset: "classica" | "caixa-preta" | "pilula" | "neon",
    opts: {
      fontSize?: number;
      highlightWordIndex?: number | null;
      uppercase?: boolean;
    } = {},
  ) {
    const { uppercase = true, ...drawOpts } = opts;
    drawCaptionLine(
      ctx as unknown as CanvasRenderingContext2D,
      text,
      540,
      800,
      { ...DEFAULT_CAPTION_STYLE, preset, uppercase },
      { fontSize: 100, ...drawOpts },
    );
  }

  it("draws the outline preset with stroke and fill", () => {
    const ctx = createFakeCtx();
    draw(ctx, "Olá mundo", "classica");
    expect(ctx.textAlign).toBe("center");
    expect(ctx.textBaseline).toBe("middle");
    expect(ctx.lineJoin).toBe("round");
    expect(ctx.lineWidth).toBeCloseTo(14, 10);
    expect(ctx.strokeStyle).toBe("rgba(0, 0, 0, 0.92)");
    expect(callsOf(ctx.calls, "measureText")).toHaveLength(0);
    expect(callsOf(ctx.calls, "roundRect")).toHaveLength(0);
    expect(callsOf(ctx.calls, "strokeText")).toEqual([
      { kind: "strokeText", args: ["OLÁ MUNDO", 540, 800] },
    ]);
    expect(callsOf(ctx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["OLÁ MUNDO", 540, 800] },
    ]);
  });

  it("draws the box preset on a rounded background", () => {
    const ctx = createFakeCtx();
    draw(ctx, "Olá mundo", "caixa-preta");
    expect(callsOf(ctx.calls, "measureText")).toEqual([
      { kind: "measureText", args: ["OLÁ MUNDO"] },
    ]);
    const rect = firstCall(ctx.calls, "roundRect");
    expect(rect.args[0] as number).toBeCloseTo(469, 10);
    expect(rect.args[1] as number).toBeCloseTo(728, 10);
    expect(rect.args[2] as number).toBeCloseTo(142, 10);
    expect(rect.args[3] as number).toBeCloseTo(144, 10);
    expect(rect.args[4] as number).toBeCloseTo(19, 10);
    const kinds = ctx.calls.map((call) => call.kind);
    expect(kinds.indexOf("beginPath")).toBeLessThan(
      kinds.indexOf("roundRect"),
    );
    expect(kinds.indexOf("roundRect")).toBeLessThan(kinds.indexOf("fill"));
    expect(fillStyleBefore(ctx.calls, indexOfKind(ctx.calls, "fill", 0))).toBe("#000000d1");
    expect(callsOf(ctx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["OLÁ MUNDO", 540, 800] },
    ]);
    expect(callsOf(ctx.calls, "strokeText")).toHaveLength(0);
  });

  it("draws the pill preset with a fully rounded background", () => {
    const ctx = createFakeCtx();
    draw(ctx, "olá", "pilula");
    const rect = firstCall(ctx.calls, "roundRect");
    expect(rect.args[0] as number).toBeCloseTo(499, 10);
    expect(rect.args[1] as number).toBeCloseTo(728, 10);
    expect(rect.args[2] as number).toBeCloseTo(82, 10);
    expect(rect.args[3] as number).toBeCloseTo(144, 10);
    expect(rect.args[4] as number).toBeCloseTo(
      (rect.args[3] as number) / 2,
      10,
    );
    expect(fillStyleBefore(ctx.calls, indexOfKind(ctx.calls, "fill", 0))).toBe("#000000d1");
    expect(callsOf(ctx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["OLÁ", 540, 800] },
    ]);
  });

  it("draws the neon preset with a glow and resets the shadow", () => {
    const ctx = createFakeCtx();
    draw(ctx, "Olá mundo", "neon");
    expect(callsOf(ctx.calls, "shadowColor")).toEqual([
      { kind: "shadowColor", args: ["#39FF8A"] },
      { kind: "shadowColor", args: ["transparent"] },
    ]);
    expect(callsOf(ctx.calls, "shadowBlur")).toEqual([
      { kind: "shadowBlur", args: [25] },
      { kind: "shadowBlur", args: [0] },
    ]);
    expect(ctx.shadowColor).toBe("transparent");
    expect(ctx.shadowBlur).toBe(0);
    expect(callsOf(ctx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["OLÁ MUNDO", 540, 800] },
    ]);
    expect(callsOf(ctx.calls, "strokeText")).toHaveLength(0);
    expect(callsOf(ctx.calls, "roundRect")).toHaveLength(0);
    expect(callsOf(ctx.calls, "measureText")).toHaveLength(0);
  });

  it("uppercases the text before measuring it", () => {
    const upperCtx = createFakeCtx();
    draw(upperCtx, "olá mundo", "caixa-preta");
    expect(callsOf(upperCtx.calls, "measureText")).toEqual([
      { kind: "measureText", args: ["OLÁ MUNDO"] },
    ]);
    expect(callsOf(upperCtx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["OLÁ MUNDO", 540, 800] },
    ]);

    const lowerCtx = createFakeCtx();
    draw(lowerCtx, "olá mundo", "caixa-preta", { uppercase: false });
    expect(callsOf(lowerCtx.calls, "measureText")).toEqual([
      { kind: "measureText", args: ["olá mundo"] },
    ]);
    expect(callsOf(lowerCtx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["olá mundo", 540, 800] },
    ]);
  });

  it("highlights the active word in the karaoke path", () => {
    const ctx = createFakeCtx();
    draw(ctx, "um dois três", "classica", { highlightWordIndex: 1 });
    expect(callsOf(ctx.calls, "fillText")).toEqual([
      { kind: "fillText", args: ["UM", 480, 800] },
      { kind: "fillText", args: ["DOIS", 510, 800] },
      { kind: "fillText", args: ["TRÊS", 560, 800] },
    ]);
    expect(
      fillStyleBefore(ctx.calls, indexOfKind(ctx.calls, "fillText", 0)),
    ).toBe("#FFFFFF");
    expect(
      fillStyleBefore(ctx.calls, indexOfKind(ctx.calls, "fillText", 1)),
    ).toBe("#FFE600");
    expect(
      fillStyleBefore(ctx.calls, indexOfKind(ctx.calls, "fillText", 2)),
    ).toBe("#FFFFFF");
    expect(ctx.textAlign).toBe("center");
    expect(callsOf(ctx.calls, "strokeText")).toEqual(callsOf(ctx.calls, "fillText").map((call) => ({ kind: "strokeText", args: call.args })));
    expect(callsOf(ctx.calls, "measureText")).toHaveLength(4);
  });

  it("draws nothing for empty text", () => {
    const ctx = createFakeCtx();
    draw(ctx, "", "classica");
    expect(ctx.calls).toHaveLength(0);
    expect(ctx.textAlign).toBe("start");
  });
});
