import { describe, expect, it } from "vitest";

import { insertCaptionCue, removeCaptionCue, moveCaptionCue, adjustCaptionCue, adjustClipEdge, clipTrimWindow, adjustTimedWord, clipTimedWordsToRange, isHookSegment, validateCaptionCues, MAX_CLIP_SECONDS, MAX_CLIPS, MIN_CLIP_SECONDS, normalizeClips, applyVideoMode, DEFAULT_VIDEO_ADJUST, normalizeVideoAdjust, framedVideoRect, videoAdjustTransform, applyClipSettingsToAll, applyClipSettingsToClip, DEFAULT_CAPTION_STYLE, isVideoMode, videoModeFromLegacy, normalizeSceneLayout, SCENE_LAYOUT_OPTIONS, buildCaptionCues, dedupeTimedWords, normalizeCaptionText, splitHalfAdjust, normalizeHookBackground, HOOK_BACKGROUND_OPTIONS, hookBackgroundOption, selectClipsAcrossTimeline, splitClipAt, type Clip } from "./clips";

const clip = (overrides: Partial<{
  title: string;
  hook: string;
  start: number;
  end: number;
  score: number;
  reason: string;
  hashtags: string[];
  framingMode: Clip["framingMode"];
  orientation: Clip["orientation"];
  videoMode: Clip["videoMode"]; hookSegment?: Clip["hookSegment"]; hookSegmentEnabled?: boolean;
  cropX: number;
}> = {}) => ({
  title: "Momento marcante",
  hook: "Você não vai acreditar nisso",
  start: 10,
  end: 40,
  score: 90,
  reason: "Tem uma ideia completa e um bom gancho.",
  hashtags: ["cortes", "#video", "destaque"],
  ...overrides,
});

describe("video adjust", () => {
  it("uses current behavior as defaults for old projects", () => {
    expect(normalizeVideoAdjust(undefined)).toEqual(DEFAULT_VIDEO_ADJUST);
    expect(normalizeVideoAdjust(null)).toEqual(DEFAULT_VIDEO_ADJUST);
    expect(DEFAULT_VIDEO_ADJUST).toEqual({ zoom: 1, offsetX: 0, offsetY: 0, foregroundScale: 100, blurStrength: 32, backgroundDarken: 35, brightness: 100, contrast: 100, saturation: 100, speed: 1 });
  });
  it("clamps ranges and validates background color", () => {
    expect(normalizeVideoAdjust({ zoom: 9, offsetX: -99, offsetY: 99, foregroundScale: 10, blurStrength: 99, backgroundDarken: -5, backgroundColor: "red" })).toEqual({ zoom: 2.5, offsetX: -50, offsetY: 50, foregroundScale: 50, blurStrength: 60, backgroundDarken: 0, brightness: 100, contrast: 100, saturation: 100, speed: 1 });
    expect(normalizeVideoAdjust({ backgroundColor: " #1a1246 " }).backgroundColor).toBe("#1a1246");
    expect(normalizeVideoAdjust({ zoom: Number.NaN }).zoom).toBe(1);
  });
  it("builds the preview transform combining zoom, foreground and offsets", () => {
    expect(videoAdjustTransform({ zoom: 2, foregroundScale: 50, offsetX: 10, offsetY: -5 }, "blurred")).toBe("translate(10%, -5%) scale(1)");
    expect(videoAdjustTransform({ zoom: 2, foregroundScale: 50 }, "cropped")).toBe("translate(0%, 0%) scale(2)");
  });
  it("frames blurred foreground centered with scale and offsets", () => {
    const rect = framedVideoRect({ canvasWidth: 1080, canvasHeight: 1920, sourceWidth: 1920, sourceHeight: 1080, mode: "blurred", adjust: { foregroundScale: 50, offsetX: 10, offsetY: 0 } });
    expect(rect.width).toBe(540);
    expect(rect.height).toBe(303.75);
    expect(rect.x).toBe(378);
    expect(rect.y).toBeCloseTo(808.125);
  });
  it("combines cropX face framing with manual offset and zoom in cropped mode", () => {
    const rect = framedVideoRect({ canvasWidth: 1080, canvasHeight: 1920, sourceWidth: 1920, sourceHeight: 1080, mode: "cropped", cropX: 100, adjust: { zoom: 1, offsetX: 10, offsetY: 0 } });
    expect(rect.height).toBe(1920);
    expect(rect.x).toBeCloseTo(-2333.333 + 108, 2);
  });
});

describe("video modes", () => {
  const fullClip = (overrides: Parameters<typeof clip>[0] = {}) => ({ ...clip(overrides), id: "clip-1", exportUrl: "/video.mp4" });
  it("derives the mode from legacy fields", () => {
    expect(videoModeFromLegacy(clip())).toBe("blurred");
    expect(videoModeFromLegacy(clip({ framingMode: "focus" }))).toBe("cropped");
    expect(videoModeFromLegacy(clip({ orientation: "horizontal" }))).toBe("original");
  });
  it("prefers a valid videoMode and ignores an invalid one", () => {
    expect(videoModeFromLegacy(clip({ videoMode: "cropped", orientation: "horizontal" }))).toBe("cropped");
    expect(videoModeFromLegacy(clip({ videoMode: "cinema" as never, framingMode: "focus" }))).toBe("cropped");
  });
  it("applies blurred preserving orientation without mutating the original", () => {
    const original = fullClip({ framingMode: "focus", orientation: "horizontal", cropX: 30 });
    const result = applyVideoMode(original, "blurred");
    expect(result).not.toBe(original);
    expect(result.videoMode).toBe("blurred"); expect(result.orientation).toBe("horizontal");
    expect(result.orientation).toBe("horizontal");
    expect(result.framingMode).toBe("full");
    expect(original.videoMode).toBeUndefined();
    expect(result.cropX).toBe(30);
  });
  it("applies cropped as vertical focus", () => {
    const result = applyVideoMode(fullClip({ orientation: "horizontal" }), "cropped");
    expect(result.videoMode).toBe("cropped");
    expect(result.framingMode).toBe("focus");
    expect(result.orientation).toBe("horizontal");
  });
  it("applies original as horizontal keeping framingMode", () => {
    const result = applyVideoMode(fullClip({ framingMode: "focus", orientation: "horizontal" }), "original");
    expect(result.videoMode).toBe("original");
    expect(result.framingMode).toBe("focus");
    expect(result.orientation).toBe("horizontal");
  });
  it("legenda sem duplicar e com espaços (passo 58)", () => { expect(normalizeCaptionText("HEIN!HEIN! ARODA")).toBe("HEIN! HEIN! ARODA"); const words = [{ word: "HEIN!", start: 1, end: 1.2 }, { word: "HEIN!", start: 1.02, end: 1.22 }, { word: "a", start: 1.3, end: 1.4 }, { word: "roda", start: 1.45, end: 1.7 }]; expect(dedupeTimedWords(words)).toHaveLength(3); expect(buildCaptionCues(words, 3)[0]?.text).toBe("HEIN! a roda"); }); it("metades da dividida ajustáveis separadamente (passo 58)", () => { const clipDividida = { splitTopOffsetX: -20, splitTopOffsetY: 10, splitTopZoom: 1.5, splitBottomOffsetX: 30, splitBottomOffsetY: -5, splitBottomZoom: 9 }; expect(splitHalfAdjust(clipDividida, "top")).toEqual({ offsetX: -20, offsetY: 10, zoom: 1.5 }); expect(splitHalfAdjust(clipDividida, "bottom")).toEqual({ offsetX: 30, offsetY: -5, zoom: 2 }); expect(splitHalfAdjust({}, "top")).toEqual({ offsetX: 0, offsetY: 0, zoom: 1 }); }); it("guards video mode values", () => {
    expect(isVideoMode("blurred")).toBe(true);
    expect(isVideoMode("cropped")).toBe(true);
    expect(isVideoMode("original")).toBe(true);
    expect(isVideoMode("cinema")).toBe(false);
    expect(isVideoMode(undefined)).toBe(false);
  });
  it("new clips are born blurred and explicit modes are kept", () => {
    expect(normalizeClips([clip()], 120)[0]?.videoMode).toBe("blurred");
    expect(normalizeClips([clip({ videoMode: "cropped" })], 120)[0]?.videoMode).toBe("cropped");
});

});

describe("selectClipsAcrossTimeline", () => {
  it("reserves high-quality clips from early, middle, and late regions", () => {
    const candidates = [
      { start: 5, end: 25, score: 99 },
      { start: 35, end: 55, score: 95 },
      { start: 110, end: 130, score: 91 },
      { start: 155, end: 175, score: 89 },
      { start: 220, end: 240, score: 88 },
      { start: 270, end: 290, score: 87 },
    ];
    const result = selectClipsAcrossTimeline(candidates, 4, 300);
    expect(result.map((item) => item.start)).toEqual([5, 110, 155, 220]);
  });

  it("fills remaining slots by score when some timeline regions have no candidates", () => {
    const candidates = [
      { start: 10, end: 30, score: 90 },
      { start: 20, end: 40, score: 85 },
      { start: 30, end: 50, score: 80 },
    ];
    expect(selectClipsAcrossTimeline(candidates, 3, 300)).toHaveLength(3);
  });

  it("returns no candidates for invalid duration or limit", () => {
    const candidates = [{ start: 10, end: 30, score: 90 }];
    expect(selectClipsAcrossTimeline(candidates, 0, 300)).toEqual([]);
    expect(selectClipsAcrossTimeline(candidates, 2, 0)).toEqual([]);
  });
});

describe("normalizeClips", () => {
  it("normalizes valid clips and adds stable IDs", () => {
    const result = normalizeClips([clip()], 120);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ id: "100-400", start: 10, end: 40, score: 90 });
    expect(result[0]?.hashtags).toEqual(["#cortes", "#video", "#destaque"]);
  });

  it("clamps clip bounds and enforces the maximum duration", () => {
    const result = normalizeClips([clip({ start: -5, end: 200 })], 120);
    expect(result[0]?.start).toBe(0);
    expect(result[0]?.end).toBe(MAX_CLIP_SECONDS);
  });

  it("drops clips with non-finite times or scores", () => {
    const result = normalizeClips([
      clip({ start: Number.NaN }),
      clip({ end: Number.POSITIVE_INFINITY }),
      clip({ score: Number.NaN }),
    ], 120);
    expect(result).toEqual([]);
  });

  it("drops clips without valid display fields or hashtags", () => {
    const result = normalizeClips([
      clip({ title: null as unknown as string }),
      clip({ hashtags: null as unknown as string[] }),
    ], 120);
    expect(result).toEqual([]);
  });

  it("removes heavily overlapping clips and caps the result count", () => {
    const result = normalizeClips(
      Array.from({ length: MAX_CLIPS + 2 }, (_, index) =>
        clip({ start: index * 20, end: index * 20 + MIN_CLIP_SECONDS + 5, score: 100 - index }),
      ),
      600,
    );
    expect(result).toHaveLength(MAX_CLIPS);
  });

  it("keeps only one of two heavily overlapping suggestions", () => {
    const result = normalizeClips([
      clip({ start: 10, end: 50, score: 95 }),
      clip({ start: 15, end: 45, score: 80 }),
    ], 120);
    expect(result).toHaveLength(1);
  });

  it("never rounds a clip end beyond a fractional source duration", () => {
    const result = normalizeClips([clip({ start: 0, end: 10.06 })], 10.06);
    expect(result).toHaveLength(1);
    expect(result[0]?.start).toBe(0);
    expect(result[0]?.end).toBe(10);
    expect(result[0]!.end).toBeLessThanOrEqual(10.06);
    expect(result[0]!.end - result[0]!.start).toBeGreaterThanOrEqual(MIN_CLIP_SECONDS);
  });

  it("preserves the minimum length near a fractional source boundary", () => {
    const result = normalizeClips([clip({ start: 110.06, end: 120.06 })], 120.06);
    expect(result).toHaveLength(1);
    expect(result[0]!.end).toBeLessThanOrEqual(120.06);
    expect(result[0]!.end - result[0]!.start).toBeGreaterThanOrEqual(MIN_CLIP_SECONDS);
  });

  it("returns no clips when the source is shorter than the minimum clip duration", () => {
    expect(normalizeClips([clip({ start: 0, end: 5 })], 5)).toEqual([]);
  });
});


describe("adjustClipEdge", () => {
  const base = normalizeClips([clip({ start: 10, end: 40 })], 120)[0]!;

  it("never trims a clip below the 10-second minimum", () => {
    expect(adjustClipEdge(base, "end", -100, 120).end).toBe(20);
    expect(adjustClipEdge(base, "start", 100, 120).start).toBe(30);
  });

  it("keeps the clip inside the source and below the 90-second maximum", () => {
    const long = normalizeClips([clip({ start: 10, end: 90 })], 120)[0]!;
    expect(adjustClipEdge(long, "start", -100, 120).start).toBe(0);
    expect(adjustClipEdge(long, "end", 100, 120).end).toBe(100);
  });

  it("never rounds an adjusted end beyond a fractional source duration", () => {
    const shortSource = normalizeClips([clip({ start: 0, end: 10.09 })], 10.09)[0]!;
    const adjusted = adjustClipEdge(shortSource, "end", 100, 10.09);
    expect(adjusted.end).toBe(10);
    expect(adjusted.end).toBeLessThanOrEqual(10.09);
    expect(adjusted.end - adjusted.start).toBeGreaterThanOrEqual(MIN_CLIP_SECONDS);
  });

  it("keeps B-roll intervals inside a trimmed clip and advances the source offset", () => {
    const withBroll = { ...base, brollOverlays: [{
      id: "overlay", name: "Apoio", file: new Blob(["x"], { type: "video/mp4" }),
      start: 12, end: 30, sourceOffset: 3, layout: "pip" as const, scale: 35, transitionIn: 0, transitionOut: 0,
    }] };
    const trimmedStart = adjustClipEdge(withBroll, "start", 5, 120);
    expect(trimmedStart.brollOverlays?.[0]).toMatchObject({ start: 15, end: 30, sourceOffset: 6 });
    const trimmedEnd = adjustClipEdge(withBroll, "end", -15, 120);
    expect(trimmedEnd.brollOverlays?.[0]).toMatchObject({ start: 12, end: 25, sourceOffset: 3 });
  });

  it("does not restart B-roll fade-in when trimming past its completed fade", () => {
    const withBroll = { ...base, brollOverlays: [{ id: "fade", name: "Apoio", file: new Blob(["x"], { type: "video/mp4" }), start: 12, end: 30, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 2, transitionOut: 2 }] };
    expect(adjustClipEdge(withBroll, "start", 3, 120)).toBe(withBroll);
    expect(adjustClipEdge(withBroll, "start", 5, 120).brollOverlays?.[0]).toMatchObject({ start: 15, transitionIn: 0, transitionOut: 2 });
  });

  it("does not introduce a new B-roll fade-out when trimming before the original fade", () => {
    const withBroll = { ...base, brollOverlays: [{ id: "fade", name: "Apoio", file: new Blob(["x"], { type: "video/mp4" }), start: 12, end: 30, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 0, transitionOut: 2 }] };
    expect(adjustClipEdge(withBroll, "end", -11, 120)).toBe(withBroll);
    expect(adjustClipEdge(withBroll, "end", -12, 120).brollOverlays?.[0]).toMatchObject({ end: 28, transitionOut: 0 });
  });

  it("refuses to trim through a camera dissolve or ease-in-out crop segment", () => {
    const angle = { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 };
    const withCamera = { ...base, cameraAngles: [angle], cameraSwitches: [{ at: 12, angleId: "camera-b", transitionDuration: 2 }] };
    expect(adjustClipEdge(withCamera, "start", 3, 120)).toBe(withCamera);
    expect(adjustClipEdge(withCamera, "start", 4, 120).cameraSwitches?.[0]).toMatchObject({ at: 14, transitionDuration: 0 });
    const withCameraEnd = { ...base, cameraAngles: [angle], cameraSwitches: [{ at: 32, angleId: "camera-b", transitionDuration: 2 }] };
    expect(adjustClipEdge(withCameraEnd, "end", -7, 120)).toBe(withCameraEnd);
    const withCrop = { ...base, cropKeyframes: [{ at: 12, x: 20 }, { at: 22, x: 80, easing: "ease-in-out" as const }] };
    expect(adjustClipEdge(withCrop, "start", 7, 120)).toBe(withCrop);
    expect(adjustClipEdge(withCrop, "end", -20, 120)).toBe(withCrop);
  });

  it("keeps captions, camera switches and crop keyframes inside a trimmed start", async () => {
    const { getCropXAtTime } = await import("./crop-edit");
    const angle = { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 };
    const enriched = {
      ...base,
      captions: [{ start: 12, end: 18, text: "Legenda" }],
      wordTimings: [{ word: "Olá", start: 12, end: 18 }],
      cameraAngles: [angle],
      cameraSwitches: [{ at: 12, angleId: "camera-b", transitionDuration: 2 }, { at: 32, angleId: "camera-b", transitionDuration: 1 }],
      cropX: 50,
      cropKeyframes: [{ at: 12, x: 30 }, { at: 35, x: 80 }],
    };
    const trimmed = adjustClipEdge(enriched, "start", 5, 120);
    expect(trimmed.start).toBe(15);
    expect(trimmed.captions).toEqual([{ start: 15, end: 18, text: "Legenda" }]);
    expect(trimmed.wordTimings?.[0]).toMatchObject({ start: 15, end: 18 });
    expect(trimmed.cameraSwitches?.[0]).toMatchObject({ at: 15, angleId: "camera-b", transitionDuration: 0 });
    expect(trimmed.cropKeyframes?.[0]?.at).toBe(15);
    expect(getCropXAtTime(trimmed.cropKeyframes ?? [], 15, 50, trimmed.start)).toBeCloseTo(getCropXAtTime(enriched.cropKeyframes, 15, 50, enriched.start));
  });

  it("keeps captions, camera switches and crop keyframes inside a trimmed end", () => {
    const angle = { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 };
    const enriched = {
      ...base,
      captions: [{ start: 32, end: 38, text: "Legenda" }],
      cameraAngles: [angle],
      cameraSwitches: [{ at: 12, angleId: "camera-b", transitionDuration: 2 }, { at: 29, angleId: "camera-b", transitionDuration: 2 }],
      cropX: 50,
      cropKeyframes: [{ at: 12, x: 30 }, { at: 35, x: 80 }],
    };
    const trimmed = adjustClipEdge(enriched, "end", -12, 120);
    expect(trimmed.end).toBe(28);
    expect(trimmed.captions).toEqual([]);
    expect(trimmed.cameraSwitches).toEqual([{ at: 12, angleId: "camera-b", transitionDuration: 2 }]);
    expect(trimmed.cropKeyframes?.at(-1)?.at).toBe(28);
  });

  it("ignores non-finite adjustments and invalid source durations", () => {
    expect(adjustClipEdge(base, "start", Number.NaN, 120)).toEqual(base);
    expect(adjustClipEdge(base, "end", 1, 5)).toEqual(base);
  });
});


describe("editable caption cues", () => {
  it("groups timed words into editable phrases", async () => {
    const { buildCaptionCues } = await import("./clips");
    expect(buildCaptionCues([
      { word: "Olá", start: 0, end: 0.3 },
      { word: "mundo", start: 0.3, end: 0.7 },
      { word: "inteiro", start: 0.7, end: 1.1 },
      { word: "vamos", start: 1.1, end: 1.4 },
    ])).toEqual([
      { start: 0, end: 1.1, text: "Olá mundo inteiro" },
      { start: 1.1, end: 1.4, text: "vamos" },
    ]);
  });

  it("finds the active cue and allows edited text to replace the original phrase", async () => {
    const { captionCueAt } = await import("./clips");
    const cues = [{ start: 1, end: 2, text: "Texto corrigido" }];
    expect(captionCueAt(cues, 1.5)).toBe("Texto corrigido");
    expect(captionCueAt(cues, 2)).toBe("");
  });

  it("validates cue data and rejects malformed or oversized captions", async () => {
    const { validateCaptionCues } = await import("./clips");
    expect(validateCaptionCues([{ start: 0, end: 1, text: "Válida" }])).toBe(true);
    expect(validateCaptionCues([{ start: -1, end: 1, text: "Inválida" }])).toBe(false);
    expect(validateCaptionCues([{ start: 0, end: 1, text: 42 as unknown as string }])).toBe(false);
    expect(validateCaptionCues([{ start: 0, end: 1, text: "x".repeat(241) }])).toBe(false);
  });
});


describe("advanced caption style", () => {
  it("accepts supported customization and rejects unsafe values", async () => {
    const { DEFAULT_CAPTION_STYLE, validateCaptionStyle } = await import("./clips");
    expect(validateCaptionStyle(DEFAULT_CAPTION_STYLE)).toBe(true);
    expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, fontSize: 120, positionY: 85, color: "#ffffff" })).toBe(true);
    expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, fontSize: 500 })).toBe(false);
    expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, positionY: 10 })).toBe(false);
    expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, color: "red" })).toBe(false);
        expect(validateCaptionStyle({...DEFAULT_CAPTION_STYLE, fontFamily: "Comic Sans MS"})).toBe(true);
        expect(validateCaptionStyle({...DEFAULT_CAPTION_STYLE, fontFamily: ""})).toBe(false);
            expect(validateCaptionStyle({...DEFAULT_CAPTION_STYLE, animation: "word-highlight"})).toBe(true);
    expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, animation: "bounce" as never })).toBe(false);
    const legacyStyle = { ...DEFAULT_CAPTION_STYLE } as Partial<typeof DEFAULT_CAPTION_STYLE>;
    delete legacyStyle.animation;
    expect(validateCaptionStyle(legacyStyle as typeof DEFAULT_CAPTION_STYLE)).toBe(true);
  });
});

describe("new caption style model", () => {
    it("accepts the 11 preset ids and the 3 legacy aliases", async () => {
          const { DEFAULT_CAPTION_STYLE, validateCaptionStyle } = await import("./clips");
          const { CAPTION_PRESET_IDS } = await import("./caption-presets");
          expect(CAPTION_PRESET_IDS).toHaveLength(11);
          for (const preset of CAPTION_PRESET_IDS) {
                  expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, preset })).toBe(true);
          }
          for (const preset of ["creator", "classic", "minimal"]) {
                  expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, preset: preset as never })).toBe(true);
          }
    });

    it("rejects unknown preset ids", async () => {
          const { DEFAULT_CAPTION_STYLE, validateCaptionStyle } = await import("./clips");
          for (const preset of ["rainbow", "neon-glow", ""]) {
                  expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, preset: preset as never })).toBe(false);
          }
    });

    it("validates the new caption style fields", async () => {
          const { DEFAULT_CAPTION_STYLE, validateCaptionStyle } = await import("./clips");
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, highlightColor: "#FFE600" })).toBe(true);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, highlightColor: "yellow" })).toBe(false);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, fontFamily: "Anton" })).toBe(true);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, fontFamily: "" })).toBe(false);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, uppercase: false })).toBe(true);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, uppercase: "yes" as never })).toBe(false);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, wordsPerCue: 2 })).toBe(true);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, wordsPerCue: 5 })).toBe(true);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, wordsPerCue: 1 })).toBe(false);
          expect(validateCaptionStyle({ ...DEFAULT_CAPTION_STYLE, wordsPerCue: 6 })).toBe(false);
    });

    it("defaults to the classica preset with karaoke highlighting", async () => {
          const { DEFAULT_CAPTION_STYLE } = await import("./clips");
          expect(DEFAULT_CAPTION_STYLE.preset).toBe("classica");
          expect(DEFAULT_CAPTION_STYLE.animation).toBe("word-highlight");
          expect(DEFAULT_CAPTION_STYLE.uppercase).toBe(true);
          expect(DEFAULT_CAPTION_STYLE.wordsPerCue).toBe(3);
          expect(DEFAULT_CAPTION_STYLE.fontFamily).toBe("Montserrat");
    });
});

describe("caption timeline timing", () => {
  const cues = [
    { start: 10, end: 11, text: "Primeiro" },
    { start: 11.2, end: 12.4, text: "Segundo" },
    { start: 12.5, end: 13.5, text: "Terceiro" },
  ];

  it("moves cue boundaries with tenth-second precision", () => {
    expect(adjustCaptionCue(cues, 1, "start", 11.4, 10, 20)[1]?.start).toBe(11.4);
    expect(adjustCaptionCue(cues, 1, "end", 12.2, 10, 20)[1]?.end).toBe(12.2);
  });

  it("prevents overlap with neighboring cues and preserves a minimum duration", () => {
    expect(adjustCaptionCue(cues, 1, "start", 9, 10, 20)[1]?.start).toBe(11);
    expect(adjustCaptionCue(cues, 1, "end", 19, 10, 20)[1]?.end).toBe(12.5);
    const shortened = adjustCaptionCue(cues, 1, "end", 11.21, 10, 20);
    expect(shortened[1]!.end - shortened[1]!.start).toBeGreaterThanOrEqual(0.1);
  });



  it("moves a caption block without changing its duration or overlapping neighbors", () => {
    const moved = moveCaptionCue(cues, 1, 0.6, 10, 20);
    expect(moved[1]).toEqual({ start: 11.3, end: 12.5, text: "Segundo" });
    expect(moved[1]!.end - moved[1]!.start).toBeCloseTo(1.2);
    expect(moved[1]!.start).toBeGreaterThanOrEqual(moved[0]!.end);
    expect(moved[1]!.end).toBeLessThanOrEqual(moved[2]!.start);
  });

  it("clamps movement to clip and neighboring cue boundaries", () => {
    expect(moveCaptionCue(cues, 1, -9, 10, 20)[1]?.start).toBe(11);
    expect(moveCaptionCue(cues, 1, 9, 10, 20)[1]?.end).toBe(12.5);
    expect(moveCaptionCue(cues, 0, -9, 10, 20)[0]?.start).toBe(10);
    expect(moveCaptionCue(cues, 2, 9, 10, 13.5)[2]?.end).toBe(13.5);
  });

  it("returns the original cue list for invalid movement inputs", () => {
    expect(moveCaptionCue(cues, -1, 1, 10, 20)).toBe(cues);
    expect(moveCaptionCue(cues, 1, Number.NaN, 10, 20)).toBe(cues);
  });

  it("inserts a manual caption in the next available gap without overlapping", () => {
    expect(insertCaptionCue(cues, 11.5, 10, 20)).toEqual([
      cues[0], cues[1], { start: 12.4, end: 12.5, text: "Nova legenda" }, cues[2],
    ]);
    expect(insertCaptionCue(cues, 13.5, 10, 20)?.at(-1)).toEqual({ start: 13.5, end: 15.5, text: "Nova legenda" });
  });

  it("handles a free gap exactly one tenth of a second wide", () => {
    expect(insertCaptionCue([
      { start: 10, end: 11, text: "Antes" },
      { start: 11.1, end: 12, text: "Depois" },
    ], 10, 10, 20)).toEqual([
      { start: 10, end: 11, text: "Antes" },
      { start: 11, end: 11.1, text: "Nova legenda" },
      { start: 11.1, end: 12, text: "Depois" },
    ]);
  });

  it("removes only the selected cue and leaves the source list unchanged", () => {
    const original = [...cues];
    expect(removeCaptionCue(cues, 1)).toEqual([cues[0], cues[2]]);
    expect(cues).toEqual(original);
  });

  it("returns the original list for an invalid removal index", () => {
    expect(removeCaptionCue(cues, -1)).toBe(cues);
    expect(removeCaptionCue(cues, 3)).toBe(cues);
  });

  it("returns null when there is no available gap or inputs are invalid", () => {
    expect(insertCaptionCue([{ start: 10, end: 20, text: "Completa" }], 10, 10, 20)).toBeNull();
    expect(insertCaptionCue(cues, Number.NaN, 10, 20)).toBeNull();
  });

  it("leaves the cue list unchanged for invalid indices or non-finite input", () => {
    expect(adjustCaptionCue(cues, -1, "start", 11, 10, 20)).toBe(cues);
    expect(adjustCaptionCue(cues, 1, "end", Number.NaN, 10, 20)).toBe(cues);
  });
});


describe("splitClipAt", () => {
  const clip: Clip = {
    id: "clip-1", title: "Entrevista", hook: "Um momento importante", start: 5, end: 45,
    score: 90, reason: "Trecho forte", hashtags: ["#corte"],
    captions: [
      { start: 6, end: 10, text: "Antes" },
      { start: 12, end: 22, text: "Na divisão" },
      { start: 24, end: 30, text: "Depois" },
    ],
  };

  it("splits a clip into two valid parts and partitions captions", () => {
    const result = splitClipAt(clip, 20);
    expect(result).not.toBeNull();
    expect(result?.[0].end).toBe(20);
    expect(result?.[1].start).toBe(20);
    expect(result?.[0].captions?.map((cue) => cue.text)).toEqual(["Antes", "Na divisão"]);
    expect(result?.[1].captions?.map((cue) => cue.text)).toEqual(["Na divisão", "Depois"]);
    expect(result?.[0].id).not.toBe(result?.[1].id);
  });

  it("blocks splitting inside an active audio fade", () => {
    const withFades = { ...clip, start: 0, end: 40, audioSettings: {
      includeOriginal: true, originalVolume: 100, originalFadeIn: 12, originalFadeOut: 12,
      backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0,
      narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100,
      narrationOffset: 8, narrationFadeIn: 5, narrationFadeOut: 1, duckMusicDuringNarration: false,
    } };
    expect(splitClipAt(withFades, 11)).toBeNull();
    expect(splitClipAt(withFades, 29)).toBeNull();
    expect(splitClipAt(withFades, 12)).toBeNull();
  });

  it("rebases music and narration source positions on the second part", () => {
    const withAudio = { ...clip, audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 2, originalFadeOut: 2, backgroundMusic: new Blob(["music"], { type: "audio/mpeg" }), backgroundVolume: 20, backgroundFadeIn: 2, backgroundFadeOut: 2, narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100, narrationOffset: 4, narrationFadeIn: 1, narrationFadeOut: 1, narrationDuration: 30, duckMusicDuringNarration: true, backgroundMusicOffset: 3, narrationSourceOffset: 1 } };
    const [left, right] = splitClipAt(withAudio, 20)!;
    expect(left.audioSettings).toMatchObject({ originalFadeOut: 0, backgroundFadeOut: 0, narrationFadeOut: 0 });
    expect(right.audioSettings).toMatchObject({ originalFadeIn: 0, backgroundFadeIn: 0, backgroundMusicOffset: 18, narrationOffset: 0, narrationSourceOffset: 12, narrationFadeIn: 0 });
  });
  it("blocks splitting inside a narration fade-out when its duration is known", () => {
    const withFade = { ...clip, audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0, backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0, narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100, narrationOffset: 4, narrationFadeIn: 0, narrationFadeOut: 5, narrationDuration: 20, narrationSourceOffset: 0, duckMusicDuringNarration: false } };
    expect(splitClipAt(withFade, 24)).not.toBeNull();
    expect(splitClipAt(withFade, 25)).toBeNull();
  });

  it("calculates narration fade-out against the remaining source duration after a prior split", () => {
    const withRebasedVoice = { ...clip, start: 0, end: 40, audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0, backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0, narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100, narrationOffset: 3, narrationFadeIn: 0, narrationFadeOut: 8, narrationDuration: 20, narrationSourceOffset: 6, duckMusicDuringNarration: false } };
    expect(splitClipAt(withRebasedVoice, 10)).not.toBeNull();
    expect(splitClipAt(withRebasedVoice, 11)).toBeNull();
  });

  it("blocks splitting during narration fade-out when media duration is not available yet", () => {
    const withFade = { ...clip, audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0, backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0, narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100, narrationOffset: 4, narrationFadeIn: 0, narrationFadeOut: 2, duckMusicDuringNarration: false } };
    expect(splitClipAt(withFade, 20)).toBeNull();
  });

  it("keeps narration delay when the split happens before narration begins", () => {
    const withAudio = { ...clip, audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0, backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0, narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100, narrationOffset: 22, narrationFadeIn: 1, narrationFadeOut: 1, duckMusicDuringNarration: false } };
    const [, right] = splitClipAt(withAudio, 20)!;
    expect(right.audioSettings).toMatchObject({ narrationOffset: 7, narrationSourceOffset: 0, narrationFadeIn: 1 });
  });
  it("rejects boundaries that would create parts shorter than ten seconds", () => {
    expect(splitClipAt(clip, 14.9)).toBeNull();
    expect(splitClipAt(clip, 35.1)).toBeNull();
    expect(splitClipAt(clip, Number.NaN)).toBeNull();
  });
});

describe("B-roll splitting", () => {
  it("blocks a split inside an active B-roll fade", () => {
    const fadeIn = { id: "fade-in", name: "Apoio", file: new Blob(["x"], { type: "video/mp4" }), start: 15, end: 25, sourceOffset: 0, layout: "pip" as const, scale: 35, transitionIn: 2, transitionOut: 0 };
    const fadeOut = { ...fadeIn, id: "fade-out", start: 15, end: 21, transitionIn: 0, transitionOut: 2 };
    const sourceClip = { ...clip({ start: 0, end: 40 }), id: "broll-split", brollOverlays: [] };
    expect(splitClipAt({ ...sourceClip, brollOverlays: [fadeIn] }, 16)).toBeNull();
    expect(splitClipAt({ ...sourceClip, brollOverlays: [fadeOut] }, 20)).toBeNull();
  });

  it("clips an overlay at the split and advances its source offset on the second part", () => {
    const clip = {
      id: "broll-split", title: "Corte", hook: "Hook", start: 0, end: 20, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#broll"],
      brollOverlays: [{ id: "overlay", name: "Apoio", file: new Blob(["x"], { type: "video/mp4" }), start: 5, end: 15, sourceOffset: 2, layout: "pip" as const, scale: 35, transitionIn: 0.3, transitionOut: 0.3 }],
    };
    const result = splitClipAt(clip, 10);
    expect(result).not.toBeNull();
    if (!result) throw new Error("Expected the B-roll clip to split.");
    const [first, second] = result;
    expect(first.brollOverlays?.[0]).toMatchObject({ start: 5, end: 10, sourceOffset: 2, transitionOut: 0 });
    expect(second.brollOverlays?.[0]).toMatchObject({ start: 10, end: 15, sourceOffset: 7, transitionIn: 0 });
  });
});

describe("manual word timing", () => {
  const words = [{ word: "Olá", start: 1, end: 2 }, { word: "mundo", start: 2, end: 3 }];
  it("adjusts word boundaries without overlapping neighbors", () => {
    expect(adjustTimedWord(words, 0, "end", 1.8, 0, 10)[0]?.end).toBe(1.8);
    expect(adjustTimedWord(words, 1, "start", 2.2, 0, 10)[1]?.start).toBe(2.2);
    expect(adjustTimedWord(words, 0, "end", 2.5, 0, 10)[0]?.end).toBe(2);
    expect(adjustTimedWord(words, 1, "start", 1.5, 0, 10)[1]?.start).toBe(2);
  });
  it("keeps a minimum 50 ms word duration", () => {
    expect(adjustTimedWord(words, 0, "end", 1.01, 0, 10)[0]?.end).toBe(1.05);
  });
});

describe("word timing while trimming and splitting", () => {
  it("clips word intervals to the new boundaries and removes too-short remnants", () => {
    const clip = {
      id: "word-trim", title: "Corte", hook: "Hook", start: 0, end: 30, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#palavras"],
      wordTimings: [{ word: "Olá", start: 12, end: 18 }, { word: "mundo", start: 18, end: 18.04 }],
    };
    const startTrim = adjustClipEdge({ ...clip, start: 10 }, "start", 5, 120);
    expect(startTrim.wordTimings).toEqual([{ word: "Olá", start: 15, end: 18 }]);
    const endTrim = adjustClipEdge(clip, "end", -15, 120);
    expect(endTrim.wordTimings).toEqual([{ word: "Olá", start: 12, end: 15 }]);
  });
});

describe("clipTimedWordsToRange", () => {
  it("clips word intervals to both edges and drops remnants under 50 ms", () => {
    const words = [{ word: "Olá", start: 12, end: 18 }, { word: "mundo", start: 18, end: 18.04 }];
    expect(clipTimedWordsToRange(words, 10, 15)).toEqual([{ word: "Olá", start: 12, end: 15 }]);
    expect(clipTimedWordsToRange(words, 15, 30)).toEqual([{ word: "Olá", start: 15, end: 18 }]);
  });
});


describe("caption cue validation", () => {
  it("accepts ordered, non-overlapping cues inside the clip", () => {
    expect(validateCaptionCues([
      { start: 10, end: 11, text: "Primeira" },
      { start: 11, end: 12, text: "Segunda" },
    ], 10, 12)).toBe(true);
  });

  it("rejects zero-length, overlapping, unordered and out-of-range cues", () => {
    expect(validateCaptionCues([{ start: 10, end: 10, text: "Vazia" }], 10, 12)).toBe(false);
    expect(validateCaptionCues([{ start: 10, end: 11, text: "A" }, { start: 10.5, end: 12, text: "B" }], 10, 12)).toBe(false);
    expect(validateCaptionCues([{ start: 11, end: 12, text: "B" }, { start: 10, end: 11, text: "A" }], 10, 12)).toBe(false);
    expect(validateCaptionCues([{ start: 9, end: 10.5, text: "Antes" }], 10, 12)).toBe(false);
    expect(validateCaptionCues([{ start: 11, end: 13, text: "Depois" }], 10, 12)).toBe(false);
  });

  it("rejects invalid clip ranges", () => {
    expect(validateCaptionCues([], 10, 10)).toBe(false);
    expect(validateCaptionCues([], Number.NaN, 12)).toBe(false);
  });
});


describe("hook segment", () => { it("accepts a valid segment inside the clip", () => { expect(isHookSegment({ start: 12, end: 15 }, 10, 40)).toBe(true); }); it("rejects segments outside the clip or with invalid duration", () => { expect(isHookSegment({ start: 5, end: 8 }, 10, 40)).toBe(false); expect(isHookSegment({ start: 38, end: 41 }, 10, 40)).toBe(false); expect(isHookSegment({ start: 15, end: 15 }, 10, 40)).toBe(false); expect(isHookSegment({ start: 12, end: 13 }, 10, 40)).toBe(false); expect(isHookSegment({ start: 12, end: 20 }, 10, 40)).toBe(false); expect(isHookSegment(null, 10, 40)).toBe(false); expect(isHookSegment(undefined, 10, 40)).toBe(false); }); it("keeps a valid hook segment when adjusting edges", () => { const original = { ...clip({ start: 10, end: 40, hookSegment: { start: 12, end: 15 }, hookSegmentEnabled: true }), id: "clip-hook-keep" }; const result = adjustClipEdge(original, "start", 1, 120); expect(result.hookSegment).toEqual({ start: 12, end: 15 }); expect(result.hookSegmentEnabled).toBe(true); }); it("drops a hook segment that falls outside adjusted edges", () => { const original = { ...clip({ start: 10, end: 40, hookSegment: { start: 12, end: 15 }, hookSegmentEnabled: true }), id: "clip-hook-drop" }; const result = adjustClipEdge(original, "start", 10, 120); expect(result.hookSegment).toBeUndefined(); expect(result.hookSegmentEnabled).toBeUndefined(); }); }); describe("camera and crop edits when splitting a clip", () => {
  it("blocks splitting in the middle of a multicamera dissolve", () => {
    const angle = { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 };
    const activeDissolve = { id: "camera-split-active", title: "Corte", hook: "Hook", start: 0, end: 40, score: 90, reason: "Teste", hashtags: ["#corte", "#video", "#camera"], cameraAngles: [angle], cameraSwitches: [{ at: 9, angleId: "camera-b", transitionDuration: 2 }] };
    expect(splitClipAt(activeDissolve, 10)).toBeNull();
  });

  it("keeps camera selection and trims a dissolve at the split boundary", () => {
    const angle = { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 };
    const clip = {
      id: "camera-split", title: "Corte", hook: "Hook", start: 0, end: 20, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#camera"],
      cameraAngles: [angle],
      cameraSwitches: [{ at: 8, angleId: "camera-b", transitionDuration: 2 }],
    };
    const [left, right] = splitClipAt(clip, 10)!;
    expect(left.cameraSwitches).toEqual([{ at: 8, angleId: "camera-b", transitionDuration: 2 }]);
    expect(right.cameraSwitches).toEqual([{ at: 10, angleId: "camera-b", transitionDuration: 0 }]);
  });

  it("anchors linear crop motion at the split so both parts keep the same framing", async () => {
    const { getCropXAtTime } = await import("./crop-edit");
    const clip = {
      id: "crop-split", title: "Corte", hook: "Hook", start: 0, end: 20, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#crop"],
      cropX: 50,
      cropKeyframes: [{ at: 5, x: 20 }, { at: 15, x: 80 }],
    };
    const [left, right] = splitClipAt(clip, 10)!;
    expect(left.cropKeyframes?.at(-1)).toEqual({ at: 10, x: 50 });
    expect(right.cropKeyframes?.[0]).toEqual({ at: 10, x: 50 });
    expect(getCropXAtTime(left.cropKeyframes ?? [], 8, 50, left.start)).toBeCloseTo(getCropXAtTime(clip.cropKeyframes, 8, 50, clip.start));
    expect(getCropXAtTime(right.cropKeyframes ?? [], 12, 50, right.start)).toBeCloseTo(getCropXAtTime(clip.cropKeyframes, 12, 50, clip.start));
  });

  it("refuses to split inside an ease-in-out crop segment rather than changing its motion curve", () => {
    const clip = {
      id: "crop-ease-split", title: "Corte", hook: "Hook", start: 0, end: 20, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#crop"],
      cropKeyframes: [{ at: 5, x: 20 }, { at: 15, x: 80, easing: "ease-in-out" as const }],
    };
    expect(splitClipAt(clip, 10)).toBeNull();
  });
});

describe("apply clip settings to all", () => {
  const styledClip = (id: string, overrides: Partial<Clip> = {}): Clip => ({
    ...clip(),
    id,
    exportUrl: `/${id}.mp4`,
    title: `Corte ${id}`,
    hook: `Gancho ${id}`,
    start: 10,
    end: 40,
    hookSegment: { start: 12, end: 15 },
    hookSegmentEnabled: false,
    hookEnabled: true,
    videoMode: "blurred",
    captionStyle: { ...DEFAULT_CAPTION_STYLE },
    ...overrides,
  });

  it("copia estilo de legenda, modo de vídeo e liga/desliga para os outros cortes", () => {
    const source = styledClip("fonte", {
      videoMode: "original",
      hookEnabled: false,
      hookSegmentEnabled: true,
      captionStyle: {
        ...DEFAULT_CAPTION_STYLE,
        fontSize: 96,
        color: "#ff0000",
        highlightColor: "#00ff00",
        backgroundColor: "#0000ff",
        positionY: 88,
        uppercase: true,
        wordsPerCue: 4,
      },
    });
    const target = styledClip("alvo", { videoMode: "cropped", hookEnabled: true, hookSegmentEnabled: false });
    const result = applyClipSettingsToAll([source, target], "fonte");
    const copied = result[1]!;
    expect(copied.captionStyle).toEqual(source.captionStyle);
    expect(copied.captionStyle).not.toBe(source.captionStyle);
    expect(copied.videoMode).toBe("original");
    expect(copied.orientation).toBe("horizontal");
    expect(copied.hookEnabled).toBe(false);
    expect(copied.hookSegmentEnabled).toBe(true);
  });

  it("preserva título, gancho, tempos e trecho gancho de cada corte", () => {
    const source = styledClip("fonte", { hook: "Gancho fonte", title: "Fonte", start: 0, end: 20, hookSegment: { start: 1, end: 4 } });
    const target = styledClip("alvo", { hook: "Gancho alvo", title: "Alvo", start: 30, end: 70, hookSegment: { start: 33, end: 36 } });
    const copiedClips = applyClipSettingsToAll([source, target], "fonte");
    const copiedSource = copiedClips[0]!;
    const copiedTarget = copiedClips[1]!;
    expect(copiedTarget.title).toBe("Alvo");
    expect(copiedTarget.hook).toBe("Gancho alvo");
    expect(copiedTarget.start).toBe(30);
    expect(copiedTarget.end).toBe(70);
    expect(copiedTarget.hookSegment).toEqual({ start: 33, end: 36 });
    expect(copiedSource.title).toBe("Fonte");
  });

  it("não muta os cortes originais", () => {
    const source = styledClip("fonte");
    const target = styledClip("alvo");
    const clips = [source, target];
    const result = applyClipSettingsToAll(clips, "fonte");
    expect(result).not.toBe(clips);
    expect(result[0]).not.toBe(source);
    expect(result[1]).not.toBe(target);
    expect(target.captionStyle).toEqual(DEFAULT_CAPTION_STYLE);
    expect(target.videoMode).toBe("blurred");
  });

  it("não quebra com um corte só nem com fonte inexistente", () => {
    const only = styledClip("unico");
    expect(applyClipSettingsToAll([only], "unico")).toHaveLength(1);
    expect(applyClipSettingsToAll([only], "inexistente")[0]).toEqual(only);
    expect(applyClipSettingsToAll([], "inexistente")).toEqual([]);
  });

  it("aplica a função a um corte preservando os campos próprios", () => {
    const source = styledClip("fonte", { videoMode: "cropped" });
    const target = styledClip("alvo");
    const result = applyClipSettingsToClip(source, target);
    expect(result.videoMode).toBe("cropped");
    expect(result.framingMode).toBe("focus");
    expect(result.orientation).toBe("vertical");
    expect(result.id).toBe("alvo");
  });
});


describe("clipTrimWindow", () => {
  it("limita os sliders a uma janela ao redor do corte, não ao vídeo inteiro", () => {
    expect(clipTrimWindow({ start: 600, end: 615 }, { start: 600, end: 615 }, 3600)).toEqual({ min: 585, max: 630 });
  });

  it("não desloca a janela enquanto o corte é ajustado dentro dela", () => {
    expect(clipTrimWindow({ start: 600, end: 615 }, { start: 595, end: 620 }, 3600)).toEqual({ min: 585, max: 630 });
  });

  it("expande só o necessário quando passos finos saem da janela", () => {
    expect(clipTrimWindow({ start: 600, end: 615 }, { start: 580, end: 640 }, 3600)).toEqual({ min: 565, max: 655 });
  });

  it("respeita o começo e o fim do vídeo", () => {
    expect(clipTrimWindow({ start: 5, end: 20 }, { start: 5, end: 20 }, 3600)).toEqual({ min: 0, max: 35 });
    expect(clipTrimWindow({ start: 3580, end: 3595 }, { start: 3580, end: 3595 }, 3600)).toEqual({ min: 3565, max: 3600 });
  });
});

describe("modos de cena (Passo 56)", () => {
  it("oferece dividida, título, gradiente e zoom além do padrão", () => {
    expect(SCENE_LAYOUT_OPTIONS.map((o) => o.value)).toEqual([
      "padrao", "dividida", "titulo", "gradiente", "zoom",
    ]);
  });
  it("normaliza valor desconhecido para padrão", () => {
    expect(normalizeSceneLayout("dividida")).toBe("dividida");
    expect(normalizeSceneLayout("outro")).toBe("padrao");
    expect(normalizeSceneLayout(undefined)).toBe("padrao");
  });
});

describe("fundos do gancho (Passo 57)", () => {
  it("oferece jornal, faixas, papel, marca-texto, balão e gradiente", () => {
    expect(HOOK_BACKGROUND_OPTIONS.map((o) => o.value)).toContain("jornal");
    expect(HOOK_BACKGROUND_OPTIONS.map((o) => o.value)).toContain("faixa-vermelha");
    expect(HOOK_BACKGROUND_OPTIONS).toHaveLength(8);
  });
  it("texto legível: fundo claro usa texto escuro e vice-versa", () => {
    expect(hookBackgroundOption("jornal").color).toBe("#1f2937");
    expect(hookBackgroundOption("faixa-vermelha").color).toBe("#ffffff");
    expect(normalizeHookBackground("x")).toBe("nenhum"); expect(hookBackgroundOption("nenhum").background).toBe("transparent");
  });
});
