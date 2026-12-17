import { describe, expect, it } from "vitest";

import { DEFAULT_CAPTION_STYLE, type Clip, type TimedWord } from "./clips";
import {
  applyNicheTemplateToAllClips,
  applyNicheTemplateToClip,
  describeNicheTemplate,
  isNicheTemplate,
  NICHE_TEMPLATES,
  nicheTemplateFromClip,
  parseCustomNicheTemplates,
  removeCustomNicheTemplate,
  serializeCustomNicheTemplates,
  upsertCustomNicheTemplate,
  type NicheTemplate,
} from "./niche-templates";

const clip = (overrides: Partial<Clip> = {}): Clip => ({
  id: "clip-1",
  title: "Título do corte",
  hook: "Texto do gancho",
  start: 10,
  end: 40,
  score: 90,
  reason: "Motivo",
  hashtags: ["#cortes"],
  captionStyle: { ...DEFAULT_CAPTION_STYLE, fontSize: 42 },
  videoMode: "original",
  hookEnabled: false,
  hookSegment: { start: 12, end: 15 },
  hookSegmentEnabled: false,
  ...overrides,
});

const words: TimedWord[] = [
  { word: "olá", start: 10.2, end: 10.6 },
  { word: "mundo", start: 10.7, end: 11.1 },
  { word: "depois", start: 20, end: 20.4 },
  { word: "pausa", start: 35, end: 35.5 },
];

const template = (overrides: Partial<NicheTemplate> = {}): NicheTemplate => ({
  id: "teste",
  name: "Teste",
  description: "Modelo de teste",
  captionPreset: "viral",
  videoMode: "cropped",
  hookEnabled: true,
  hookSegmentEnabled: true,
  cleanupEnabled: true,
  ...overrides,
});

describe("ready-made niche templates", () => {
  it("offers the six niches with unique ids and plain descriptions", () => {
    expect(NICHE_TEMPLATES.map((item) => item.name)).toEqual([
      "Podcast",
      "Loja / Vendas",
      "Igreja",
      "Humor",
      "Educação",
      "Notícias",
    ]);
    expect(new Set(NICHE_TEMPLATES.map((item) => item.id)).size).toBe(6);
    for (const item of NICHE_TEMPLATES) {
      expect(item.description.length).toBeGreaterThan(20);
      expect(isNicheTemplate(item)).toBe(true);
    }
  });

  it("only combines settings the editor already has", () => {
    const combinations = new Set(
      NICHE_TEMPLATES.map((item) =>
        [
          item.captionPreset,
          item.videoMode,
          item.hookEnabled,
          item.hookSegmentEnabled,
          item.cleanupEnabled,
        ].join("/"),
      ),
    );
    expect(combinations.size).toBe(NICHE_TEMPLATES.length);
    expect(NICHE_TEMPLATES.some((item) => item.cleanupEnabled)).toBe(true);
    expect(NICHE_TEMPLATES.some((item) => !item.cleanupEnabled)).toBe(true);
    expect(NICHE_TEMPLATES.some((item) => !item.hookEnabled)).toBe(true);
  });

  it("rejects invalid template definitions", () => {
    expect(isNicheTemplate(null)).toBe(false);
    expect(isNicheTemplate({ ...template(), name: "  " })).toBe(false);
    expect(isNicheTemplate({ ...template(), captionPreset: "inventado" })).toBe(false);
    expect(isNicheTemplate({ ...template(), videoMode: "cinema" })).toBe(false);
    expect(isNicheTemplate({ ...template(), hookEnabled: "sim" })).toBe(false);
    expect(isNicheTemplate({ ...template(), cleanupEnabled: undefined })).toBe(false);
  });

  it("describes what changes in plain Portuguese", () => {
    const lines = describeNicheTemplate(template());
    expect(lines).toHaveLength(5);
    expect(lines[0]).toContain("Legenda:");
    expect(lines).toContain("Vídeo: vídeo recortado");
    expect(lines).toContain("Gancho de texto: ligado");
    expect(lines).toContain("Trecho gancho: ligado");
    expect(lines).toContain("Remoção de silêncio: ligada");
    expect(describeNicheTemplate(template({ cleanupEnabled: false }))).toContain(
      "Remoção de silêncio: desligada",
    );
  });
});

describe("applying a niche template", () => {
  it("changes preset, video mode, hook toggles and cleanup", () => {
    const result = applyNicheTemplateToClip(clip(), template(), words);
    expect(result.captionStyle?.preset).toBe("viral");
    expect(result.videoMode).toBe("cropped");
    expect(result.orientation).toBe("vertical");
    expect(result.framingMode).toBe("focus");
    expect(result.hookEnabled).toBe(true);
    expect(result.hookSegmentEnabled).toBe(true);
    expect(result.cleanup?.enabled).toBe(true);
    expect(result.cleanup?.keepRanges.length).toBeGreaterThan(0);
    for (const range of result.cleanup?.keepRanges ?? []) {
      expect(range.start).toBeGreaterThanOrEqual(10);
      expect(range.end).toBeLessThanOrEqual(40);
    }
  });

  it("preserves title, hook text, times and the hook segment", () => {
    const original = clip();
    const result = applyNicheTemplateToClip(original, template(), words);
    expect(result.title).toBe(original.title);
    expect(result.hook).toBe(original.hook);
    expect(result.start).toBe(original.start);
    expect(result.end).toBe(original.end);
    expect(result.hookSegment).toEqual(original.hookSegment);
    expect(result.hashtags).toEqual(original.hashtags);
    expect(result.captionStyle?.fontSize).toBe(42);
    expect(original.captionStyle?.preset).toBe(DEFAULT_CAPTION_STYLE.preset);
  });

  it("turns cleanup off without dropping its detected ranges", () => {
    const original = clip({
      cleanup: {
        enabled: true,
        removeFillers: false,
        keepRanges: [{ start: 10, end: 12 }],
      },
    });
    const result = applyNicheTemplateToClip(
      original,
      template({ cleanupEnabled: false }),
      words,
    );
    expect(result.cleanup).toEqual({
      enabled: false,
      removeFillers: false,
      keepRanges: [{ start: 10, end: 12 }],
    });
  });

  it("does not enable cleanup when there is no speech in the clip", () => {
    const result = applyNicheTemplateToClip(clip(), template(), []);
    expect(result.cleanup?.enabled ?? false).toBe(false);
    expect(result.captionStyle?.preset).toBe("viral");
  });

  it("applies to every clip, keeping each clip's own title, hook and times", () => {
    const first = clip();
    const second = clip({
      id: "clip-2",
      title: "Outro título",
      hook: "Outro gancho",
      start: 30,
      end: 45,
      hookSegment: { start: 32, end: 35 },
    });
    const result = applyNicheTemplateToAllClips(
      [first, second],
      first.id,
      template(),
      words,
    );
    expect(result).toHaveLength(2);
    for (const item of result) {
      expect(item.captionStyle?.preset).toBe("viral");
      expect(item.videoMode).toBe("cropped");
      expect(item.hookEnabled).toBe(true);
      expect(item.hookSegmentEnabled).toBe(true);
      expect(item.cleanup?.enabled).toBe(true);
    }
    expect(result[1]?.title).toBe("Outro título");
    expect(result[1]?.hook).toBe("Outro gancho");
    expect(result[1]?.start).toBe(30);
    expect(result[1]?.end).toBe(45);
    expect(result[1]?.hookSegment).toEqual({ start: 32, end: 35 });
    // Os trechos de fala são de cada corte, não cópia do primeiro.
    expect(result[1]?.cleanup?.keepRanges).not.toEqual(
      result[0]?.cleanup?.keepRanges,
    );
  });

  it("leaves the list untouched when the source clip is missing", () => {
    const clips = [clip()];
    expect(applyNicheTemplateToAllClips(clips, "nada", template(), words)).toBe(
      clips,
    );
  });
});

describe("custom niche templates", () => {
  it("builds a template from the clip's current settings", () => {
    const saved = nicheTemplateFromClip(
      clip({
        captionStyle: { ...DEFAULT_CAPTION_STYLE, preset: "neon" },
        videoMode: "blurred",
        hookEnabled: true,
        hookSegmentEnabled: true,
        cleanup: { enabled: true, removeFillers: true, keepRanges: [] },
      }),
      "  Meu modelo  ",
      "custom-1",
    );
    expect(saved).toMatchObject({
      id: "custom-1",
      name: "Meu modelo",
      captionPreset: "neon",
      videoMode: "blurred",
      hookEnabled: true,
      hookSegmentEnabled: true,
      cleanupEnabled: true,
      custom: true,
    });
  });

  it("refuses an empty name and falls back for an unknown preset", () => {
    expect(nicheTemplateFromClip(clip(), "   ", "custom-1")).toBeNull();
    const saved = nicheTemplateFromClip(
      clip({
        captionStyle: {
          ...DEFAULT_CAPTION_STYLE,
          preset: "inventado" as never,
        },
      }),
      "Meu modelo",
      "custom-2",
    );
    expect(saved?.captionPreset).toBe(DEFAULT_CAPTION_STYLE.preset);
  });

  it("saves, reads back and deletes a custom template", () => {
    const saved = nicheTemplateFromClip(clip(), "Meu modelo", "custom-1");
    expect(saved).not.toBeNull();
    const list = upsertCustomNicheTemplate([], saved as NicheTemplate);
    expect(list).toHaveLength(1);
    const restored = parseCustomNicheTemplates(
      serializeCustomNicheTemplates(list),
    );
    expect(restored).toEqual(list);
    expect(removeCustomNicheTemplate(restored, "custom-1")).toEqual([]);
    expect(removeCustomNicheTemplate(restored, "outro")).toEqual(restored);
  });

  it("replaces a saved template with the same id instead of duplicating", () => {
    const first = template({ id: "custom-1", name: "Antes", custom: true });
    const second = template({ id: "custom-1", name: "Depois", custom: true });
    expect(upsertCustomNicheTemplate([first], second)).toEqual([second]);
  });

  it("ignores broken or invalid stored data", () => {
    expect(parseCustomNicheTemplates(null)).toEqual([]);
    expect(parseCustomNicheTemplates("")).toEqual([]);
    expect(parseCustomNicheTemplates("não é json")).toEqual([]);
    expect(parseCustomNicheTemplates('{"id":"x"}')).toEqual([]);
    const valid = template({ id: "custom-1", custom: true });
    const raw = JSON.stringify([valid, valid, { id: "quebrado" }, 42]);
    expect(parseCustomNicheTemplates(raw)).toEqual([valid]);
  });
});
