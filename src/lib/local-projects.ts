import { DEFAULT_CAPTION_STYLE, isClipFramingMode, isClipOrientation, isHookSegment, isVideoMode, validateCaptionCues, validateCaptionStyle, type CaptionStyle, type Clip, type Segment } from "./clips";
import { captionPresetStyle, resolveCaptionFontFamily, resolveCaptionPresetId } from "./caption-presets";
import { parseYouTubeUrl } from "./youtube";
import { isStorageQuotaError } from "./storage-errors";
import { BROLL_FILE_TYPES } from "./broll-edit"; import { validateClipCleanup } from "./cleanup"; import { isValidCensorExcluded } from "./profanity";

const DB_NAME = "corta-ai-studio-local";
const DB_VERSION = 1;
const STORE_NAME = "projects";
const MAX_PROJECT_FILE_BYTES = 600 * 1024 * 1024;

export function normalizeLocalProjectName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function validateLocalProject(value: unknown): void {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new TypeError("Identificação do projeto inválida.");
  }
  const project = value as LocalProject;
  if (typeof project.id !== "string" || !project.id.trim() || project.id.length > 128 || typeof project.name !== "string" || !project.name.trim() || project.name.length > 100 || typeof project.fileName !== "string" || !project.fileName.trim() || project.fileName.length > 255) {
    throw new TypeError("Identificação do projeto inválida.");
  }
  if (!Array.isArray(project.segments) || project.segments.length > 400) throw new RangeError("Quantidade de trechos inválida.");
  if (!Array.isArray(project.clips) || project.clips.length > 24) throw new RangeError("Quantidade de cortes inválida.");
  if (project.sourceUrl !== undefined &&
      (typeof project.sourceUrl !== "string" || !project.sourceUrl.trim() || !parseYouTubeUrl(project.sourceUrl))) {
    throw new TypeError("URL de origem inválida.");
  }
  if (project.sourceType === "file" && project.sourceUrl !== undefined) {
    throw new TypeError("Um projeto de arquivo local não pode ter URL do YouTube.");
  }
  if (project.activeId !== null && (typeof project.activeId !== "string" || !project.activeId.trim() || project.activeId.length > 128)) throw new TypeError("Corte ativo inválido.");
  if (project.sourceType !== undefined && project.sourceType !== "file" && project.sourceType !== "youtube") {
    throw new TypeError("Origem do projeto inválida.");
  }
  if (typeof project.goal !== "string" || project.goal.length > 300) throw new TypeError("Objetivo do projeto inválido.");
  if (!Number.isSafeInteger(project.updatedAt) || project.updatedAt <= 0) throw new TypeError("Data do projeto inválida.");

  const isYouTube = project.sourceType === "youtube" || Boolean(project.sourceUrl);
  if (isYouTube) {
    if (
      !project.sourceUrl ||
      !parseYouTubeUrl(project.sourceUrl) ||
      project.file ||
      !Number.isFinite(project.duration) ||
      project.duration < 0 ||
      project.duration > 30 * 60 ||
      (project.duration === 0 && (project.segments.length > 0 || project.clips.length > 0))
    ) {
      throw new TypeError("Link do YouTube inválido para salvar como projeto.");
    }
  } else {
    if (!(project.file instanceof Blob) || project.file.size <= 0 || project.file.size > MAX_PROJECT_FILE_BYTES || !project.file.type.startsWith("video/")) {
      throw new TypeError("Arquivo de vídeo inválido para salvar o projeto.");
    }
    if (!Number.isFinite(project.duration) || project.duration <= 0 || project.duration > 30 * 60) {
      throw new RangeError("Duração inválida para salvar o projeto.");
    }
  }

  let totalTranscriptChars = 0;
  for (const segment of project.segments) {
    if (segment === null || typeof segment !== "object" || Array.isArray(segment) || !Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.start < 0 || segment.end <= segment.start || (project.duration > 0 && segment.end > project.duration + 1) || typeof segment.text !== "string" || segment.text.length > 4000) {
      throw new TypeError("Trecho de transcrição inválido.");
    }
    totalTranscriptChars += segment.text.length;
    if (totalTranscriptChars > 120_000) throw new RangeError("Transcrição extensa demais para salvar o projeto.");
  }
  const clipIds = new Set<string>();
  let totalAudioBytes = 0;
  let totalCameraBytes = 0;
  let totalBrollBytes = 0;
  for (const clip of project.clips) {
    if (clip === null || typeof clip !== "object" || Array.isArray(clip)) {
      throw new TypeError("Resultado de corte inválido.");
    }
    if (typeof clip.id === "string") {
      if (clipIds.has(clip.id)) throw new TypeError("Identificadores de cortes duplicados.");
      clipIds.add(clip.id);
    }
    if (clip.wordTimings !== undefined) {
      if (!Array.isArray(clip.wordTimings) || clip.wordTimings.length > 20000) throw new RangeError("O projeto excede o limite de palavras temporizadas por corte.");
      let previousEnd = clip.start;
      for (const word of clip.wordTimings) {
        if (!word || typeof word.word !== "string" || !word.word.trim() || word.word.length > 80 ||
            !Number.isFinite(word.start) || !Number.isFinite(word.end) || word.start < clip.start || word.end > clip.end ||
            word.end - word.start < 0.05 || word.start < previousEnd - 0.01) {
          throw new TypeError("Temporização de palavra inválida.");
        }
        previousEnd = word.end;
      }
    }
    if (clip.cropX !== undefined && (!Number.isFinite(clip.cropX) || clip.cropX < 0 || clip.cropX > 100)) throw new TypeError("Enquadramento base inválido.");
    if (clip.framingMode !== undefined && !isClipFramingMode(clip.framingMode)) throw new TypeError("Modo de enquadramento inválido.");
    if (clip.orientation !== undefined && !isClipOrientation(clip.orientation)) throw new TypeError("Orientação do vídeo inválida.");
    if (clip.videoMode !== undefined && !isVideoMode(clip.videoMode)) throw new TypeError("Modo de vídeo inválido.");
    if (clip.videoAdjust !== undefined) {
      const adjust = clip.videoAdjust as Record<string, unknown>;
      const numericFields = ["zoom", "offsetX", "offsetY", "foregroundScale", "blurStrength", "backgroundDarken"] as const;
      if (
        !adjust ||
        typeof adjust !== "object" ||
        Array.isArray(adjust) ||
        numericFields.some(
          (field) => adjust[field] !== undefined && (typeof adjust[field] !== "number" || !Number.isFinite(adjust[field])),
        ) ||
        (adjust["backgroundColor"] !== undefined &&
          (typeof adjust["backgroundColor"] !== "string" ||
            !/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(adjust["backgroundColor"])))
      ) {
        throw new TypeError("Ajuste de vídeo inválido.");
      }
    } if (clip.hookEnabled !== undefined && typeof clip.hookEnabled !== "boolean") throw new TypeError("Gancho inválido.");
    if (clip.scenes !== undefined) { if (!Array.isArray(clip.scenes) || clip.scenes.length > 200) throw new RangeError("O projeto excede o limite de cenas por corte."); for (const scene of clip.scenes) { if (!scene || typeof scene.id !== "string" || !scene.id || scene.id.length > 80 || !Number.isFinite(scene.start) || !Number.isFinite(scene.end) || scene.start < clip.start - 0.01 || scene.end > clip.end + 0.01 || scene.end <= scene.start || !Number.isFinite(scene.zoom) || scene.zoom < 1 || scene.zoom > 2.5 || !Number.isFinite(scene.offsetX) || Math.abs(scene.offsetX) > 50 || !Number.isFinite(scene.offsetY) || Math.abs(scene.offsetY) > 50) throw new TypeError("Cena do corte inválida."); } } if (clip.cropKeyframes !== undefined) {
      if (!Array.isArray(clip.cropKeyframes) || clip.cropKeyframes.length > 20) throw new RangeError("Cada corte pode ter até 20 keyframes de enquadramento.");
      const frameTimes = new Set<number>();
      for (const frame of clip.cropKeyframes) {
        if (!frame || !Number.isFinite(frame.at) || frame.at < clip.start || frame.at > clip.end || !Number.isFinite(frame.x) || frame.x < 0 || frame.x > 100 || frameTimes.has(frame.at) || (frame.easing !== undefined && !["linear", "ease-in-out", "hold"].includes(frame.easing))) throw new TypeError("Keyframe de enquadramento inválido.");
        frameTimes.add(frame.at);
      }
    }
    if (clip.brollOverlays !== undefined) {
      if (!Array.isArray(clip.brollOverlays) || clip.brollOverlays.length > 3) throw new RangeError("Cada corte pode ter até 3 inserções de B-roll.");
      const brollIds = new Set<string>();
      for (const overlay of clip.brollOverlays) {
        if (!overlay || typeof overlay !== "object" || typeof overlay.id !== "string" || !overlay.id.trim() || brollIds.has(overlay.id) ||
            typeof overlay.name !== "string" || !overlay.name.trim() || overlay.name.length > 255 ||
            !(overlay.file instanceof Blob) || overlay.file.size <= 0 || overlay.file.size > 100 * 1024 * 1024 ||
            !(BROLL_FILE_TYPES as readonly string[]).includes(overlay.file.type.toLowerCase()) ||
            !Number.isFinite(overlay.start) || !Number.isFinite(overlay.end) || overlay.start < clip.start || overlay.end > clip.end || overlay.end <= overlay.start ||
            !Number.isFinite(overlay.sourceOffset) || overlay.sourceOffset < 0 || overlay.sourceOffset > 60 ||
            (overlay.layout !== "pip" && overlay.layout !== "full") || !Number.isFinite(overlay.scale) || overlay.scale < 20 || overlay.scale > 60 ||
            !Number.isFinite(overlay.transitionIn) || overlay.transitionIn < 0 || overlay.transitionIn > 2 ||
            !Number.isFinite(overlay.transitionOut) || overlay.transitionOut < 0 || overlay.transitionOut > 2) {
          throw new TypeError("Inserção de B-roll inválida.");
        }
        brollIds.add(overlay.id);
        totalBrollBytes += overlay.file.size;
        if (totalBrollBytes > 300 * 1024 * 1024) throw new RangeError("As inserções de B-roll excedem 300 MB por projeto.");
      }
    }
    if (clip.cameraAngles !== undefined) {
      if (!Array.isArray(clip.cameraAngles) || clip.cameraAngles.length > 3) throw new RangeError("Cada corte pode ter até 3 câmeras adicionais.");
      const angleIds = new Set<string>();
      for (const angle of clip.cameraAngles) {
        if (!angle || typeof angle !== "object" || typeof angle.id !== "string" || !angle.id.trim() || angle.id.length > 128 ||
            angleIds.has(angle.id) || typeof angle.name !== "string" || !angle.name.trim() || angle.name.length > 255 ||
            !(angle.file instanceof Blob) || angle.file.size <= 0 || angle.file.size > 300 * 1024 * 1024 ||
            !["video/mp4", "video/webm", "video/quicktime"].includes(angle.file.type.toLowerCase()) ||
            !Number.isFinite(angle.syncOffset) || angle.syncOffset < -60 || angle.syncOffset > 60) {
          throw new TypeError("Ângulo de câmera adicional inválido.");
        }
        angleIds.add(angle.id);
        totalCameraBytes += angle.file.size;
        if (totalCameraBytes > 600 * 1024 * 1024) throw new RangeError("Os ângulos adicionais excedem 600 MB por projeto.");
      }
    }
    if (clip.cameraSwitches !== undefined) {
      if (!Array.isArray(clip.cameraSwitches) || clip.cameraSwitches.length > 20) throw new RangeError("Cada corte pode ter até 20 trocas de câmera.");
      const angleIds = new Set((clip.cameraAngles ?? []).map((angle) => angle.id));
      const orderedSwitches = [...clip.cameraSwitches].sort((a, b) => (a?.at ?? Number.NEGATIVE_INFINITY) - (b?.at ?? Number.NEGATIVE_INFINITY));
      let previousSwitchEnd = Number.NEGATIVE_INFINITY;
      let previousSwitchAt = Number.NEGATIVE_INFINITY;
      for (const cameraSwitch of orderedSwitches) {
        const transitionDuration = cameraSwitch?.transitionDuration ?? 0;
        if (!cameraSwitch || typeof cameraSwitch !== "object" || !Number.isFinite(cameraSwitch.at) || cameraSwitch.at < clip.start || cameraSwitch.at > clip.end || cameraSwitch.at <= previousSwitchAt ||
            typeof cameraSwitch.angleId !== "string" || !angleIds.has(cameraSwitch.angleId) ||
            !Number.isFinite(transitionDuration) || transitionDuration < 0 || transitionDuration > 2 || cameraSwitch.at + transitionDuration > clip.end) {
          throw new TypeError("Troca de câmera inválida.");
        }
        if (cameraSwitch.at < previousSwitchEnd) throw new TypeError("As dissoluções de câmera não podem se sobrepor.");
        previousSwitchAt = cameraSwitch.at;
        previousSwitchEnd = cameraSwitch.at + transitionDuration;
      }
    }
    if (clip.audioSettings !== undefined) {
      const audio = clip.audioSettings;
      const validVolume = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100;
      const validFade = (value: number) => Number.isFinite(value) && value >= 0 && value <= 5;
      const validAudioBlob = (value: unknown) => value === undefined || (value instanceof Blob && value.size > 0 && value.size <= 25 * 1024 * 1024 && value.type.toLowerCase().startsWith("audio/"));
      if (!audio || typeof audio !== "object" || typeof audio.includeOriginal !== "boolean" ||
          !validVolume(audio.originalVolume) || !validVolume(audio.backgroundVolume) ||
          (audio.originalFadeIn !== undefined && !validFade(audio.originalFadeIn)) ||
          (audio.originalFadeOut !== undefined && !validFade(audio.originalFadeOut)) ||
          (audio.duckMusicDuringNarration !== undefined && typeof audio.duckMusicDuringNarration !== "boolean") ||
        (audio.normalizeVolume !== undefined && typeof audio.normalizeVolume !== "boolean") || (audio.censorProfanity !== undefined && typeof audio.censorProfanity !== "boolean") || (audio.censorMode !== undefined && audio.censorMode !== "beep" && audio.censorMode !== "silence") || (audio.censorExcluded !== undefined && !isValidCensorExcluded(audio.censorExcluded)) ||
          (audio.backgroundMusicOffset !== undefined && (!Number.isFinite(audio.backgroundMusicOffset) || audio.backgroundMusicOffset < 0 || audio.backgroundMusicOffset > 86_400)) ||
           (audio.narrationSourceOffset !== undefined && (!Number.isFinite(audio.narrationSourceOffset) || audio.narrationSourceOffset < 0 || audio.narrationSourceOffset > 86_400)) ||
           (audio.narrationDuration !== undefined && (!Number.isFinite(audio.narrationDuration) || audio.narrationDuration <= 0 || audio.narrationDuration > 86_400)) ||
           !validFade(audio.backgroundFadeIn) || !validFade(audio.backgroundFadeOut) ||
          !validVolume(audio.narrationVolume) || !Number.isFinite(audio.narrationOffset) || audio.narrationOffset < 0 || audio.narrationOffset > 60 ||
          !validFade(audio.narrationFadeIn) || !validFade(audio.narrationFadeOut) ||
          !validAudioBlob(audio.backgroundMusic) || !validAudioBlob(audio.narration) ||
          (audio.backgroundMusicName !== undefined && (typeof audio.backgroundMusicName !== "string" || audio.backgroundMusicName.length > 255)) ||
          (audio.narrationName !== undefined && (typeof audio.narrationName !== "string" || audio.narrationName.length > 255))) {
        throw new TypeError("Configuração de áudio do corte inválida.");
      }
      totalAudioBytes += (audio.backgroundMusic?.size ?? 0) + (audio.narration?.size ?? 0);
      if (totalAudioBytes > 100 * 1024 * 1024) throw new RangeError("As faixas de áudio deste projeto excedem 100 MB.");
    }
    if (typeof clip.id !== "string" || !clip.id.trim() || clip.id.length > 128 || typeof clip.title !== "string" || !clip.title.trim() || clip.title.length > 60 || typeof clip.hook !== "string" || clip.hook.length > 120 || typeof clip.reason !== "string" || !clip.reason.trim() || clip.reason.length > 300 || !Array.isArray(clip.hashtags) || clip.hashtags.length < 3 || clip.hashtags.length > 5 || clip.hashtags.some((tag) => typeof tag !== "string" || !tag.trim() || tag.length > 40) || !Number.isFinite(clip.score) || clip.score < 0 || clip.score > 100 || !Number.isFinite(clip.start) || !Number.isFinite(clip.end) || clip.start < 0 || clip.end - clip.start < 10 || clip.end - clip.start > 90 || clip.end > project.duration + 1 || (clip.captions !== undefined && !validateCaptionCues(clip.captions, clip.start, clip.end)) ||
        (clip.captionStyle !== undefined && !validateCaptionStyle(clip.captionStyle)) || (clip.hookSegment !== undefined && !isHookSegment(clip.hookSegment, clip.start, clip.end)) || (clip.cleanup !== undefined && !validateClipCleanup(clip.cleanup, clip.start, clip.end)) || (clip.hookSegmentEnabled !== undefined && typeof clip.hookSegmentEnabled !== "boolean")) {
      throw new TypeError("Resultado de corte inválido.");
    }
  }
  if (project.activeId && !project.clips.some((clip) => clip.id === project.activeId)) {
    throw new TypeError("Corte selecionado não pertence ao projeto.");
  }
}

export type LocalProject = {
  id: string;
  name: string;
  fileName: string;
  sourceType?: "file" | "youtube";
  sourceUrl?: string;
  file?: Blob;
  duration: number;
  goal: string;
  segments: Segment[];
  clips: Clip[];
  activeId: string | null;
  updatedAt: number;
};

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador não oferece armazenamento local compatível."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Close stale connections so a future schema upgrade is not blocked by this tab.
      db.onversionchange = () => db.close();
      if (settled) {
        // A blocked request can still succeed after another tab closes its connection.
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Não foi possível abrir a biblioteca local."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("A biblioteca está ocupada em outra aba. Feche as outras abas e tente novamente."));
    };
  });
}

function transactionComplete(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Falha ao concluir a leitura da biblioteca local."));
    transaction.onabort = () => reject(transaction.error ?? new Error("A leitura da biblioteca local foi cancelada."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha ao acessar a biblioteca local."));
  });
}

export async function saveLocalProject(project: LocalProject): Promise<void> {
  validateLocalProject(project);
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(project);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível salvar o projeto."));
      transaction.onabort = () => reject(transaction.error ?? new Error("O salvamento foi cancelado."));
    });
  } catch (error) {
    if (isStorageQuotaError(error)) {
      throw new Error("O armazenamento deste navegador está cheio. Libere espaço ou use um vídeo menor.");
    }
    throw error;
  } finally {
    db.close();
  }
}

export type LocalProjectListResult = {
  projects: LocalProject[];
  invalidCount: number;
};

// Migra o estilo de legenda de um projeto antigo para o novo modelo de presets:
// presets antigos viram os novos correspondentes, fontes antigas viram fontes do
// Google e os campos novos ganham os valores do preset quando ainda não existem.
export function migrateCaptionStyle(style: CaptionStyle): CaptionStyle {
    const preset = captionPresetStyle(resolveCaptionPresetId(style.preset));
    return {
          ...style,
          preset: preset.id,
          fontFamily: resolveCaptionFontFamily(style.fontFamily),
          highlightColor: /^#[0-9a-fA-F]{6}$/.test(style.highlightColor ?? "") ? style.highlightColor ?? preset.highlightColor : preset.highlightColor,
          uppercase: style.uppercase ?? preset.uppercase,
          wordsPerCue: style.wordsPerCue !== undefined && Number.isInteger(style.wordsPerCue) && style.wordsPerCue >= 2 && style.wordsPerCue <= 5 ? style.wordsPerCue : DEFAULT_CAPTION_STYLE.wordsPerCue ?? 3,
    };
}
// Migra um projeto local para o novo modelo de legendas, sem alterar o original.
export function migrateLocalProject(project: LocalProject): LocalProject {
    if (!project || typeof project !== "object" || !Array.isArray(project.clips)) return project;
    return {
          ...project,
          clips: project.clips.map((clip) => (clip.captionStyle === undefined ? clip : { ...clip, captionStyle: migrateCaptionStyle(clip.captionStyle) })),
    };
}
/**
 * Separates valid snapshots from malformed legacy/corrupted rows without deleting
 * or mutating anything in IndexedDB. Invalid rows remain available for recovery.
 */
export function inspectLocalProjects(rows: unknown[]): LocalProjectListResult {
  const projects: LocalProject[] = [];
  let invalidCount = 0;

  for (const row of rows) {
    try {
            const migrated = migrateLocalProject(row as LocalProject);
            validateLocalProject(migrated);
            projects.push(migrated);
    } catch {
      invalidCount += 1;
    }
  }

  projects.sort((a, b) => b.updatedAt - a.updatedAt);
  return { projects, invalidCount };
}

export async function listLocalProjectsWithIssues(): Promise<LocalProjectListResult> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const completed = transactionComplete(transaction);
    const rows = await requestResult(transaction.objectStore(STORE_NAME).getAll()) as unknown[];
    await completed;
    return inspectLocalProjects(rows);
  } finally {
    db.close();
  }
}

export async function listLocalProjects(): Promise<LocalProject[]> {
  const result = await listLocalProjectsWithIssues();
  return result.projects;
}

export async function getLocalProject(id: string): Promise<LocalProject | undefined> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const completed = transactionComplete(transaction);
    const stored = await requestResult(transaction.objectStore(STORE_NAME).get(id)) as LocalProject | undefined;
    await completed;
    if (!stored) return undefined;
      const project = migrateLocalProject(stored);
      validateLocalProject(project);
    return project;
  } finally {
    db.close();
  }
}

function normalizeProjectSearchText(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
}

export function filterLocalProjects(projects: LocalProject[], query: string): LocalProject[] {
  const normalized = normalizeProjectSearchText(query.trim());
  return [...projects]
    .filter((project) => {
      if (!normalized) return true;
      return [project.name, project.fileName, project.sourceUrl ?? ""]
        .some((value) => normalizeProjectSearchText(value).includes(normalized));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function renameLocalProject(id: string, name: string): Promise<void> {
  const normalizedName = normalizeLocalProjectName(name);
  if (!id.trim()) throw new Error("Projeto inválido.");
  if (!normalizedName || normalizedName.length > 100) {
    throw new Error("O nome deve ter entre 1 e 100 caracteres.");
  }

  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    let validationError: Error | null = null;
    request.onsuccess = () => {
      const project = request.result as LocalProject | undefined;
      if (!project) {
        transaction.abort();
        return;
      }
      try {
        validateLocalProject(project);
      } catch (error) {
        validationError = new Error(`Este projeto contém dados inconsistentes e não foi alterado: ${(error as Error).message}`);
        transaction.abort();
        return;
      }
      store.put({ ...project, name: normalizedName, updatedAt: Date.now() });
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(validationError ?? transaction.error ?? new Error("Não foi possível renomear o projeto."));
      transaction.onabort = () => reject(validationError ?? transaction.error ?? new Error("Projeto não encontrado ou renomeação cancelada."));
    });
  } finally {
    db.close();
  }
}

export async function deleteLocalProject(id: string): Promise<void> {
  if (!id.trim()) throw new TypeError("Projeto inválido.");
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível excluir o projeto."));
      transaction.onabort = () => reject(transaction.error ?? new Error("A exclusão foi cancelada."));
    });
  } finally {
    db.close();
  }
}

export function createLocalProjectId(): string {
  return globalThis.crypto.randomUUID();
}
