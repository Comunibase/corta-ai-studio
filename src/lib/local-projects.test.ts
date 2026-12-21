import { afterEach, describe, expect, it, vi } from "vitest";
import { isStorageQuotaError } from "./storage-errors";

import {
  createLocalProjectId,
  deleteLocalProject,
  filterLocalProjects,
  renameLocalProject,
  getLocalProject,
  listLocalProjects,
  saveLocalProject,
  validateLocalProject,
  normalizeLocalProjectName,
  inspectLocalProjects,
    migrateLocalProject,
    type LocalProject,
} from "./local-projects";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local project identifiers", () => {
  it("creates unique UUID-shaped identifiers", () => {
    const first = createLocalProjectId();
    const second = createLocalProjectId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/i);
    expect(second).not.toBe(first);
  });
});

describe("local project database connection recovery", () => {
  it("rejects a blocked open request and closes a connection that succeeds later", async () => {
    const database = { close: vi.fn(), onversionchange: null as ((event: IDBVersionChangeEvent) => void) | null };
    const request: {
      result: typeof database;
      onblocked: ((event: Event) => void) | null;
      onsuccess: ((event: Event) => void) | null;
      onerror: ((event: Event) => void) | null;
      onupgradeneeded: ((event: IDBVersionChangeEvent) => void) | null;
    } = {
      result: database,
      onblocked: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };
    vi.stubGlobal("indexedDB", { open: vi.fn(() => request) });

    const pending = listLocalProjects();
    request.onblocked?.(new Event("blocked"));
    await expect(pending).rejects.toThrow(
      "A biblioteca está ocupada em outra aba. Feche as outras abas e tente novamente.",
    );

    request.onsuccess?.(new Event("success"));
    expect(database.close).toHaveBeenCalledOnce();
  });
});

describe("local project storage availability", () => {
  it("returns a clear error when IndexedDB is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);

    await expect(listLocalProjects()).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(getLocalProject("project-1")).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(deleteLocalProject("project-1")).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(
      saveLocalProject({
        id: "project-1",
        name: "Projeto",
        fileName: "video.mp4",
        file: new Blob(["video"], { type: "video/mp4" }),
        duration: 30,
        goal: "",
        segments: [],
        clips: [],
        activeId: null,
        updatedAt: Date.now(),
      }),
    ).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
  });
});

describe("local project library helpers", () => {
  const projects = [
    { id: "older", name: "Viagem", fileName: "ferias.mp4", duration: 60, goal: "", segments: [], clips: [], activeId: null, updatedAt: 10 },
    { id: "newer", name: "Entrevista", fileName: "camera.mp4", duration: 90, goal: "", segments: [], clips: [], activeId: null, updatedAt: 20 },
    { id: "youtube", name: "Vídeo favorito", fileName: "YouTube · abc123", sourceType: "youtube" as const, sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-", duration: 0, goal: "", segments: [], clips: [], activeId: null, updatedAt: 15 },
  ];

  it("sorts newest first and searches name, filename and source URL", () => {
    expect(filterLocalProjects(projects, "").map((project) => project.id)).toEqual(["newer", "youtube", "older"]);
    expect(filterLocalProjects(projects, "FERIAS")).toHaveLength(1);
    expect(filterLocalProjects(projects, "férias")).toHaveLength(1);
    expect(filterLocalProjects(projects, "video")).toHaveLength(1);
    expect(filterLocalProjects(projects, "entrevista")).toHaveLength(1);
    expect(filterLocalProjects(projects, "youtube.com/watch")).toHaveLength(1);
    expect(filterLocalProjects(projects, "não existe")).toHaveLength(0);
  });

  it("does not mutate the original project array", () => {
    const original = [...projects];
    filterLocalProjects(projects, "viagem");
    expect(projects).toEqual(original);
  });
});

describe("defensive handling of malformed local project rows", () => {
  const validProject = {
    id: "safe-project", name: "Projeto", fileName: "video.mp4",
    file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
    segments: [], clips: [], activeId: null, updatedAt: Date.now(),
  };

  it("rejects null records and null nested transcript/cut entries with domain errors", () => {
    expect(() => validateLocalProject(null as never)).toThrow("Identificação do projeto inválida.");
    expect(() => validateLocalProject({ ...validProject, segments: [null] as never })).toThrow("Trecho de transcrição inválido.");
    expect(() => validateLocalProject({ ...validProject, clips: [null] as never })).toThrow("Resultado de corte inválido.");
  });
});

describe("local project snapshot validation", () => {
  const validClip = { id: "clip-1", title: "Momento marcante", hook: "Preste atenção", start: 5, end: 25, score: 90, reason: "Trecho completo", hashtags: ["#corte", "#video", "#dica"] };
  const validProject = {
    id: "audio-project", name: "Projeto de áudio", fileName: "video.mp4",
    file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
    segments: [], clips: [], activeId: null, updatedAt: Date.now(),
  };

  it("rejects unsafe project timestamps", () => {
    for (const updatedAt of [1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, 0, -1]) {
      expect(() => validateLocalProject({ ...validProject, updatedAt })).toThrow("Data do projeto inválida.");
    }
    expect(() => validateLocalProject({ ...validProject, updatedAt: Number.MAX_SAFE_INTEGER })).not.toThrow();
  });

  it("persists a project containing 24 generated clips", () => {
    const clips = Array.from({ length: 24 }, (_, index) => ({
      ...validClip,
      id: `clip-${index + 1}`,
      start: index * 20,
      end: index * 20 + 15,
    }));
    expect(() => validateLocalProject({
      ...validProject,
      duration: 480,
      clips,
      activeId: "clip-1",
    })).not.toThrow();
  });

  it("accepts valid local video and YouTube link projects", () => {
    const now = Date.now();
    const localProject = {
      id: "local-1", name: "Vídeo local", fileName: "video.mp4",
      file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
      segments: [{ start: 0, end: 30, text: "Fala do vídeo" }], clips: [validClip],
      activeId: "clip-1", updatedAt: now,
    };
    const youtubeProject = {
      id: "youtube-1", name: "Vídeo do YouTube", fileName: "YouTube · abc123DEF_-",
      sourceType: "youtube" as const, sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-",
      duration: 0, goal: "", segments: [], clips: [], activeId: null, updatedAt: now,
    };
    expect(() => validateLocalProject(localProject)).not.toThrow();
    expect(() => validateLocalProject(youtubeProject)).not.toThrow();
  });

  it("accepts persisted word timings and rejects overlapping or out-of-range words", () => {
    const base = { id: "word-project", name: "Projeto palavras", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "", segments: [], activeId: "clip-1", updatedAt: Date.now() };
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, wordTimings: [{ word: "Olá", start: 5, end: 5.4 }, { word: "mundo", start: 5.4, end: 6 }] }] })).not.toThrow();
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, wordTimings: [{ word: "Olá", start: 5, end: 6 }, { word: "mundo", start: 5.8, end: 6.5 }] }] })).toThrow("Temporização de palavra inválida.");
  });

  it("accepts persisted crop keyframes and rejects out-of-range positions", () => {
    const base = { id: "crop-project", name: "Projeto crop", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "", segments: [], activeId: "clip-1", updatedAt: Date.now() };
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropX: 45, cropKeyframes: [{ at: 5, x: 20 }, { at: 15, x: 80 }] }] })).not.toThrow();
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropX: 101 }] })).toThrow("Enquadramento base inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropKeyframes: [{ at: 5, x: 120 }] }] })).toThrow("Keyframe de enquadramento inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropKeyframes: [{ at: 4, x: 50 }] }] })).toThrow("Keyframe de enquadramento inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropKeyframes: [{ at: 26, x: 50 }] }] })).toThrow("Keyframe de enquadramento inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cropKeyframes: [{ at: 5, x: 50 }, { at: 5, x: 60 }] }] })).toThrow("Keyframe de enquadramento inválido.");
  });

  it("accepts valid video modes and rejects invalid ones", () => {
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "blurred" }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "cropped" }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "cropped" }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "original" }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "original" }] })).not.toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, videoMode: "cinema" as never }] })).toThrow("Modo de vídeo inválido.");
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, orientation: "diagonal" as never }] })).toThrow("Orientação do vídeo inválida.");
  });

  it("accepts absent or boolean hookEnabled and rejects non-boolean values", () => { expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookEnabled: true }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookEnabled: false }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookEnabled: "yes" as never }] })).toThrow("Gancho inválido."); }); it("accepts persisted B-roll overlays with valid intervals and layout", () => {
    const overlay = { id: "broll-1", name: "Detalhe", file: new Blob(["broll"], { type: "video/mp4" }), start: 8, end: 14, sourceOffset: 1, layout: "pip" as const, scale: 35, transitionIn: 0.3, transitionOut: 0.3 };
    expect(() => validateLocalProject({
      id: "broll-project", name: "Projeto B-roll", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "",
      segments: [], clips: [{ ...validClip, brollOverlays: [overlay] }], activeId: "clip-1", updatedAt: Date.now(),
    })).not.toThrow();
  });

  it("rejects an invalid hook segment", () => { expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookSegment: { start: 30, end: 33 } }] })).toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookSegment: { start: 10, end: 11 } }] })).toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookSegmentEnabled: "yes" as never }] })).toThrow(); }); it("accepts a valid hook segment", () => { expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, hookSegment: { start: 10, end: 13 }, hookSegmentEnabled: true }] })).not.toThrow(); }); it("accepts absent or valid cleanup and rejects invalid cleanup", () => { expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, cleanup: { enabled: true, removeFillers: true, keepRanges: [{ start: 6, end: 12 }, { start: 15, end: 24 }] } }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, cleanup: { enabled: false, removeFillers: false, keepRanges: [] } }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, cleanup: { enabled: true, removeFillers: true, keepRanges: [] } }] })).toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, cleanup: { enabled: true, removeFillers: true, keepRanges: [{ start: 1, end: 2 }] } }] })).toThrow(); }); it("rejects B-roll overlays outside the clip and invalid media", () => {
    const base = { id: "broll-project", name: "Projeto B-roll", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "", segments: [], activeId: "clip-1", updatedAt: Date.now() };
    const overlay = { id: "broll-1", name: "Detalhe", file: new Blob(["broll"], { type: "video/mp4" }), start: 8, end: 31, sourceOffset: 0, layout: "full" as const, scale: 35, transitionIn: 0.3, transitionOut: 0.3 };
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, brollOverlays: [overlay] }] })).toThrow("Inserção de B-roll inválida.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, brollOverlays: [{ ...overlay, file: new Blob(["x"], { type: "video/avi" }), end: 20 }] }] })).toThrow("Inserção de B-roll inválida.");
  });

  it("accepts persisted additional camera angles and switching points", () => {
    const angle = { id: "angle-b", name: "Câmera B", file: new Blob(["camera"], { type: "video/webm" }), syncOffset: -1.5 };
    expect(() => validateLocalProject({
      id: "camera-project", name: "Projeto multicâmera", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "",
      segments: [], clips: [{ ...validClip, cameraAngles: [angle], cameraSwitches: [{ at: 12, angleId: "angle-b" }] }],
      activeId: "clip-1", updatedAt: Date.now(),
    })).not.toThrow();
  });

  it("rejects invalid camera MIME types, sync offsets and unknown switch angles", () => {
    const base = { id: "camera-project", name: "Projeto multicâmera", fileName: "video.mp4",
      file: new Blob(["main"], { type: "video/mp4" }), duration: 60, goal: "", segments: [], activeId: "clip-1", updatedAt: Date.now() };
    const angle = { id: "angle-b", name: "Câmera B", file: new Blob(["camera"], { type: "video/avi" }), syncOffset: 0 };
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles: [angle] }] })).toThrow("Ângulo de câmera adicional inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles: [{ ...angle, file: new Blob(["camera"], { type: "video/mp4" }), syncOffset: 61 }] }] })).toThrow("Ângulo de câmera adicional inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraSwitches: [{ at: 12, angleId: "missing" }] }] })).toThrow("Troca de câmera inválida.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraSwitches: [{ at: 4, angleId: "angle-b" }] }] })).toThrow("Troca de câmera inválida.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraSwitches: [{ at: 26, angleId: "angle-b" }] }] })).toThrow("Troca de câmera inválida.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraSwitches: [{ at: 12, angleId: "angle-b" }, { at: 12, angleId: "angle-b" }] }] })).toThrow("Troca de câmera inválida.");
  });

  it("accepts and validates persisted music and narration blobs in a clip", () => {
    const audioSettings = {
      includeOriginal: false,
      originalVolume: 75,
      originalFadeIn: 0.5,
      originalFadeOut: 1.5,
      backgroundMusic: new Blob(["music"], { type: "audio/mpeg" }),
      backgroundMusicName: "trilha.mp3",
      backgroundVolume: 35,
      backgroundFadeIn: 1,
      backgroundFadeOut: 2,
      narration: new Blob(["voice"], { type: "audio/wav" }),
      narrationName: "voz.wav",
      narrationVolume: 90,
      narrationOffset: 4.5,
      narrationFadeIn: 0.5,
      narrationFadeOut: 1,
      duckMusicDuringNarration: true,
    };
    expect(() => validateLocalProject({
      ...validProject,
      clips: [{ ...validClip, audioSettings }],
    })).not.toThrow();
  });

  it("validates optional persisted audio source offsets", () => {
    const audioSettings = {
      includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0,
      backgroundMusic: new Blob(["music"], { type: "audio/mpeg" }), backgroundVolume: 20,
      backgroundFadeIn: 0, backgroundFadeOut: 0,
      narration: new Blob(["voice"], { type: "audio/mpeg" }), narrationVolume: 100,
      narrationOffset: 0, narrationFadeIn: 0, narrationFadeOut: 0,
      backgroundMusicOffset: 15.5, narrationSourceOffset: 3.25, narrationDuration: 18.5,
    };
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, censorProfanity: true, censorMode: "silence", censorExcluded: ["pora@0.50"] } }] })).not.toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, censorMode: "mute" } }] })).toThrow(); expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, censorExcluded: [42] } }] })).toThrow();
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, backgroundMusicOffset: -1 } }] })).toThrow("Configuração de áudio do corte inválida.");
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, narrationSourceOffset: Number.NaN } }] })).toThrow("Configuração de áudio do corte inválida.");
    expect(() => validateLocalProject({ ...validProject, clips: [{ ...validClip, audioSettings: { ...audioSettings, narrationDuration: Number.POSITIVE_INFINITY } }] })).toThrow("Configuração de áudio do corte inválida.");
  });

  it("accepts legacy audio settings without newer fade and ducking fields", () => {
    const legacyAudioSettings = {
      includeOriginal: true, originalVolume: 100, backgroundVolume: 20,
      backgroundFadeIn: 0, backgroundFadeOut: 0, narrationVolume: 100,
      narrationOffset: 0, narrationFadeIn: 0, narrationFadeOut: 0,
    };
    expect(() => validateLocalProject({
      ...validProject,
      clips: [{ ...validClip, audioSettings: legacyAudioSettings }],
    })).not.toThrow();
  });

  it("rejects invalid audio metadata and excessive audio storage", () => {
    expect(() => validateLocalProject({
      ...validProject,
      clips: [{ ...validClip, audioSettings: { includeOriginal: true, originalVolume: 101 } }],
    })).toThrow("Configuração de áudio do corte inválida.");
    const tooLarge = new Blob([new Uint8Array(25 * 1024 * 1024 + 1)], { type: "audio/mpeg" });
    expect(() => validateLocalProject({
      ...validProject,
      clips: [{ ...validClip, audioSettings: {
        includeOriginal: true, originalVolume: 100, backgroundMusic: tooLarge,
        backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0,
        narrationVolume: 100, narrationOffset: 0, narrationFadeIn: 0, narrationFadeOut: 0,
      } }],
    })).toThrow("Configuração de áudio do corte inválida.");
  });

  it("rejects overlapping camera dissolves in a saved clip", () => {
    const base = {
      id: "local-camera", name: "Vídeo", fileName: "video.mp4",
      file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
      segments: [], clips: [validClip], activeId: "clip-1", updatedAt: Date.now(),
    };
    const cameraAngles = [
      { id: "camera-b", name: "Câmera B", file: new Blob(["b"], { type: "video/mp4" }), syncOffset: 0 },
      { id: "camera-c", name: "Câmera C", file: new Blob(["c"], { type: "video/mp4" }), syncOffset: 0 },
    ];
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles, cameraSwitches: [
      { at: 10, angleId: "camera-b", transitionDuration: 1.1 },
      { at: 11, angleId: "camera-c", transitionDuration: 0.5 },
    ] }] })).toThrow("As dissoluções de câmera não podem se sobrepor.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles, cameraSwitches: [
      { at: 10, angleId: "camera-b", transitionDuration: 1 },
      { at: 11, angleId: "camera-c", transitionDuration: 0.5 },
    ] }] })).not.toThrow();
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles, cameraSwitches: [
      { at: 24.5, angleId: "camera-b", transitionDuration: 1 },
    ] }] })).toThrow("Troca de câmera inválida.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, cameraAngles, cameraSwitches: [
      { at: 24, angleId: "camera-b", transitionDuration: 1 },
    ] }] })).not.toThrow();
  });

  it("accepts analyzed YouTube projects with bounded duration, transcript and cuts", () => {
    const analyzedYouTube = {
      id: "youtube-analyzed",
      name: "Vídeo analisado",
      fileName: "YouTube · abc123DEF_-",
      sourceType: "youtube" as const,
      sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-",
      duration: 120,
      goal: "Encontrar momentos fortes",
      segments: [{ start: 1, end: 8, text: "Uma fala do vídeo" }],
      clips: [validClip],
      activeId: "clip-1",
      updatedAt: Date.now(),
    };
    expect(() => validateLocalProject(analyzedYouTube)).not.toThrow();
  });

  it("rejects missing local files, unsafe YouTube links and invalid clip bounds", () => {
    const now = Date.now();
    const base = {
      id: "local-1", name: "Vídeo", fileName: "video.mp4",
      file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
      segments: [], clips: [validClip], activeId: "clip-1", updatedAt: now,
    };
    expect(() => validateLocalProject({ ...base, file: undefined })).toThrow("Arquivo de vídeo inválido");
    expect(() => validateLocalProject({
      ...base, sourceType: "youtube", sourceUrl: "https://attacker.example/video",
    })).toThrow("URL de origem inválida.");
    expect(() => validateLocalProject({
      ...base, sourceUrl: "",
    })).toThrow("URL de origem inválida.");
    expect(() => validateLocalProject({
      ...base, sourceType: "file", sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-",
    })).toThrow("Um projeto de arquivo local não pode ter URL do YouTube.");
    expect(() => validateLocalProject({
      ...base,
      sourceType: "youtube",
      sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-",
      file: undefined,
      duration: 0,
      clips: [validClip],
    })).toThrow("Link do YouTube inválido para salvar como projeto.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, end: 200 }] })).toThrow("Resultado de corte inválido");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, captions: [{ start: 6, end: 7, text: "Legenda editada" }] }] })).not.toThrow();
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, captions: [{ start: -1, end: 7, text: "Legenda inválida" }] }] })).toThrow("Resultado de corte inválido");
    expect(() => validateLocalProject({ ...base, segments: undefined as never })).toThrow("Quantidade de trechos inválida");
    expect(() => validateLocalProject({ ...base, sourceUrl: 42 as never })).toThrow("URL de origem inválida");
    expect(() => validateLocalProject({ ...base, activeId: "" })).toThrow("Corte ativo inválido.");
    expect(() => validateLocalProject({ ...base, activeId: " " })).toThrow("Corte ativo inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, id: 42 as never }] })).toThrow("Resultado de corte inválido");
    expect(() => validateLocalProject({ ...base, clips: [{ ...validClip, id: " " }] })).toThrow("Resultado de corte inválido");
    expect(() => validateLocalProject({ ...base, clips: [validClip, { ...validClip, id: "clip-1" }] })).toThrow("Identificadores de cortes duplicados.");
    expect(() => validateLocalProject({ ...base, segments: Array.from({ length: 31 }, (_, index) => ({ start: index, end: index + 0.5, text: "x".repeat(4000) })) })).toThrow("Transcrição extensa demais para salvar o projeto.");
  });

  it("normalizes whitespace in renamed project names", () => {
    expect(normalizeLocalProjectName("  Meu   projeto  novo ")).toBe("Meu projeto novo");
  });

  it("validates snapshots before attempting IndexedDB writes", async () => {
    vi.stubGlobal("indexedDB", undefined);
    const now = Date.now();
    await expect(saveLocalProject({
      id: "bad", name: "Projeto", fileName: "video.mp4", duration: 60, goal: "",
      segments: [], clips: [], activeId: null, updatedAt: now,
    })).rejects.toThrow("Arquivo de vídeo inválido");
  });
});

describe("local project rename validation", () => {
  it("rejects blank or excessively long names before opening IndexedDB", async () => {
    await expect(renameLocalProject("project-1", "   ")).rejects.toThrow("O nome deve ter entre 1 e 100 caracteres.");
    await expect(renameLocalProject("project-1", "x".repeat(101))).rejects.toThrow("O nome deve ter entre 1 e 100 caracteres.");
    await expect(renameLocalProject("", "Projeto")).rejects.toThrow("Projeto inválido.");
  });
});

describe("local project read integrity", () => {
  it("keeps valid records visible and counts invalid rows without mutating or deleting them", () => {
    const valid = {
      id: "valid-1",
      name: "Projeto válido",
      fileName: "video.mp4",
      file: new Blob(["video"], { type: "video/mp4" }),
      duration: 60,
      goal: "",
      segments: [],
      clips: [],
      activeId: null,
      updatedAt: 20,
    };
    const malformed = { id: "broken-1", name: "Projeto antigo", updatedAt: Number.NaN };
    const rows: unknown[] = [malformed, valid, null, { id: "broken-2" }];
    const original = [...rows];

    const result = inspectLocalProjects(rows);

    expect(result.projects.map((project) => project.id)).toEqual(["valid-1"]);
    expect(result.invalidCount).toBe(3);
    expect(rows).toEqual(original);
    expect(rows[0]).toBe(malformed);
  });

  it("accepts a library containing only valid YouTube projects", () => {
    const youtube = {
      id: "youtube-1",
      name: "Canal",
      fileName: "YouTube · abc123DEF_-",
      sourceType: "youtube" as const,
      sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-",
      duration: 0,
      goal: "",
      segments: [],
      clips: [],
      activeId: null,
      updatedAt: 10,
    };

    expect(inspectLocalProjects([youtube])).toEqual({ projects: [youtube], invalidCount: 0 });
  });
});

describe("IndexedDB quota error recognition", () => {
  it("recognizes quota errors from other browser realms and legacy implementations", () => {
    expect(isStorageQuotaError({ name: "QuotaExceededError" })).toBe(true);
    expect(isStorageQuotaError({ name: "NS_ERROR_DOM_QUOTA_REACHED" })).toBe(true);
    expect(isStorageQuotaError(new DOMException("full", "QuotaExceededError"))).toBe(true);
  });

  it("does not misclassify unrelated errors or primitive values", () => {
    expect(isStorageQuotaError(new Error("failed"))).toBe(false);
    expect(isStorageQuotaError({ name: "AbortError" })).toBe(false);
    expect(isStorageQuotaError(null)).toBe(false);
    expect(isStorageQuotaError("QuotaExceededError")).toBe(false);
  });
});


describe("local project caption bounds", () => {
  const base = {
    id: "caption-project", name: "Projeto", fileName: "video.mp4",
    file: new Blob(["video"], { type: "video/mp4" }), duration: 60, goal: "",
    segments: [], clips: [{
      id: "caption-clip", title: "Corte", hook: "Hook", start: 10, end: 30, score: 90,
      reason: "Teste", hashtags: ["#corte", "#video", "#legenda"],
    }], activeId: "caption-clip", updatedAt: 100,
  };

  it("rejects captions outside the clip and overlapping cues", () => {
    expect(() => validateLocalProject({ ...base, clips: [{ ...base.clips[0]!, captions: [
      { start: 9, end: 12, text: "Fora do início" },
    ] }] })).toThrow("Resultado de corte inválido.");
    expect(() => validateLocalProject({ ...base, clips: [{ ...base.clips[0]!, captions: [
      { start: 10, end: 15, text: "Primeira" }, { start: 14, end: 18, text: "Sobreposta" },
    ] }] })).toThrow("Resultado de corte inválido.");
  });

  it("accepts captions that meet at the clip boundary without overlap", () => {
    expect(() => validateLocalProject({ ...base, clips: [{ ...base.clips[0]!, captions: [
      { start: 10, end: 20, text: "Primeira" }, { start: 20, end: 30, text: "Segunda" },
    ] }] })).not.toThrow();
  });
});

describe("legacy caption style migration", () => {
    const legacyProject = {
          id: "legacy-1",
          name: "Projeto antigo",
          fileName: "video.mp4",
          file: new Blob(["video"], { type: "video/mp4" }),
          duration: 60,
          goal: "",
          segments: [],
          clips: [
            {
                      id: "clip-1",
                      title: "Momento marcante",
                      hook: "Você não vai acreditar nisso",
                      start: 10,
                      end: 40,
                      score: 90,
                      reason: "Tem uma ideia completa e um bom gancho.",
                      hashtags: ["#cortes", "#video", "#destaque"],
                      captionStyle: {
                                  preset: "creator",
                                  fontSize: 82,
                                  color: "#d7f75b",
                                  backgroundColor: "#0c0c12",
                                  positionY: 70,
                                  fontFamily: "sans",
                                  animation: "none",
                      },
            },
            {
                      id: "clip-2",
                      title: "Outro momento",
                      hook: "Olha só isso",
                      start: 45,
                      end: 60,
                      score: 85,
                      reason: "Outro trecho forte.",
                      hashtags: ["#corte", "#video", "#destaque"],
                      captionStyle: {
                                  preset: "minimal",
                                  fontSize: 64,
                                  color: "#ffffff",
                                  backgroundColor: "#101018",
                                  positionY: 58,
                                  fontFamily: "serif",
                                  animation: "pop",
                      },
            },
                ],
          activeId: "clip-1",
          updatedAt: 100,
    } as unknown as LocalProject;

           it("maps legacy presets and fonts to the new caption model", () => {
                 const migrated = migrateLocalProject(legacyProject);
                 expect(migrated.clips[0]?.captionStyle).toMatchObject({
                         preset: "caixa-preta",
                         fontFamily: "Inter",
                         fontSize: 82,
                         color: "#d7f75b",
                         backgroundColor: "#0c0c12",
                         positionY: 70,
                         animation: "none",
                         highlightColor: "#FFE600",
                         uppercase: true,
                         wordsPerCue: 3,
                 });
                 expect(migrated.clips[1]?.captionStyle).toMatchObject({
                         preset: "fina",
                         fontFamily: "Playfair Display",
                         fontSize: 64,
                         color: "#ffffff",
                         backgroundColor: "#101018",
                         positionY: 58,
                         animation: "pop",
                         highlightColor: "#FFE600",
                         uppercase: false,
                         wordsPerCue: 3,
                 });
           });

           it("does not change the original project", () => {
                 const before = JSON.stringify(legacyProject);
                 migrateLocalProject(legacyProject);
                 expect(JSON.stringify(legacyProject)).toBe(before);
           });

           it("keeps legacy projects valid when reading the library", () => {
                 const { projects, invalidCount } = inspectLocalProjects([legacyProject]);
                 expect(invalidCount).toBe(0);
                 expect(projects).toHaveLength(1);
                 expect(projects[0]?.clips[0]?.captionStyle?.preset).toBe("caixa-preta");
                 expect(projects[0]?.clips[1]?.captionStyle?.preset).toBe("fina");
           });
});
