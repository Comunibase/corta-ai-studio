import { validateCaptionCues, validateCaptionStyle, type Clip, type Segment, type TranscribedChunk } from "./clips";
import { isStorageQuotaError } from "./storage-errors";

const DB_NAME = "corta-ai-studio-jobs";
const DB_VERSION = 1;
const STORE_NAME = "jobs";
const MAX_LOCAL_JOB_FILE_BYTES = 600 * 1024 * 1024;
const MAX_TRANSCRIPT_CHARS = 120_000;

export type LocalJobStage = "decoding" | "transcribing" | "finding" | "reviewing";
export type LocalJob = {
  id: string;
  fileName: string;
  file: Blob;
  duration: number;
  goal: string;
  stage: LocalJobStage;
  status: "processing" | "interrupted" | "failed" | "ready";
  segments?: Segment[] | undefined;
  clips?: Clip[] | undefined;
  activeId?: string | null | undefined;
  completedChunks?: TranscribedChunk[] | undefined;
  error?: string | undefined;
  createdAt: number;
  updatedAt: number;
};

export function validateLocalJob(job: LocalJob): void {
  if (job === null || typeof job !== "object" || Array.isArray(job)) {
    throw new TypeError("Identificação do trabalho inválida.");
  }
  if (
    typeof job.id !== "string" ||
    !job.id.trim() ||
    job.id.length > 128 ||
    typeof job.fileName !== "string" ||
    !job.fileName.trim() ||
    job.fileName.length > 255
  ) {
    throw new TypeError("Identificação do trabalho inválida.");
  }
  if (
    !(job.file instanceof Blob) ||
    job.file.size <= 0 ||
    job.file.size > MAX_LOCAL_JOB_FILE_BYTES ||
    !job.file.type.startsWith("video/")
  ) {
    throw new TypeError("Arquivo do trabalho inválido.");
  }
  if (!Number.isFinite(job.duration) || job.duration <= 0 || job.duration > 30 * 60) {
    throw new RangeError("Duração inválida para salvar o trabalho.");
  }
  if (typeof job.goal !== "string" || job.goal.length > 300) throw new TypeError("Objetivo do trabalho inválido.");
  if (job.error !== undefined && (typeof job.error !== "string" || job.error.length > 1000)) {
    throw new TypeError("Mensagem de erro do trabalho inválida.");
  }
  if (job.activeId !== undefined && job.activeId !== null && (typeof job.activeId !== "string" || !job.activeId.trim() || job.activeId.length > 128)) {
    throw new TypeError("Corte ativo inválido.");
  }
  if (!["decoding", "transcribing", "finding", "reviewing"].includes(job.stage)) throw new TypeError("Etapa do trabalho inválida.");
  if (!["processing", "interrupted", "failed", "ready"].includes(job.status)) throw new TypeError("Estado do trabalho inválido.");
  if (!Number.isSafeInteger(job.createdAt) || job.createdAt <= 0 || !Number.isSafeInteger(job.updatedAt) || job.updatedAt < job.createdAt) {
    throw new TypeError("Datas do trabalho inválidas.");
  }

  if (job.segments !== undefined) {
    if (!Array.isArray(job.segments) || job.segments.length > 400) throw new RangeError("Transcrição extensa demais para salvar.");
    if (job.segments.length === 0 && job.stage !== "reviewing") throw new RangeError("Transcrição ausente para retomar o trabalho.");
    let totalChars = 0;
    for (const segment of job.segments) {
      if (
        segment === null || typeof segment !== "object" || Array.isArray(segment) ||
        !Number.isFinite(segment.start) ||
        !Number.isFinite(segment.end) ||
        segment.start < 0 ||
        segment.end <= segment.start ||
        segment.end > job.duration + 1 ||
        typeof segment.text !== "string" ||
        segment.text.length > 4000
      ) {
        throw new TypeError("Trecho de transcrição inválido.");
      }
      totalChars += segment.text.length;
      if (totalChars > MAX_TRANSCRIPT_CHARS) throw new RangeError("Transcrição extensa demais para salvar.");
    }
  }

  if (job.completedChunks !== undefined) {
    if (!Array.isArray(job.completedChunks) || job.completedChunks.length > 3600) {
      throw new RangeError("Quantidade de blocos concluídos inválida.");
    }
    const seenIndexes = new Set<number>();
    let completedChunkChars = 0;
    for (const chunk of job.completedChunks) {
      if (
        chunk === null || typeof chunk !== "object" || Array.isArray(chunk) ||
        !Number.isInteger(chunk.index) ||
        chunk.index < 0 ||
        chunk.index >= 3600 ||
        seenIndexes.has(chunk.index) ||
        !Number.isFinite(chunk.start) ||
        !Number.isFinite(chunk.end) ||
        chunk.start < 0 ||
        chunk.end <= chunk.start ||
        chunk.end > job.duration + 1
      ) {
        throw new TypeError("Bloco de transcrição concluído inválido.");
      }
      seenIndexes.add(chunk.index);
      if (
        chunk.segment !== null &&
        (typeof chunk.segment !== "object" ||
          !Number.isFinite(chunk.segment.start) ||
          !Number.isFinite(chunk.segment.end) ||
          chunk.segment.start < chunk.start - 0.05 ||
          chunk.segment.end > chunk.end + 0.05 ||
          chunk.segment.end <= chunk.segment.start ||
          typeof chunk.segment.text !== "string" ||
          chunk.segment.text.length > 5000)
      ) {
        throw new TypeError("Resultado do bloco de transcrição inválido.");
      }
      if (chunk.segment) {
        completedChunkChars += chunk.segment.text.length;
        if (completedChunkChars > MAX_TRANSCRIPT_CHARS) {
          throw new RangeError("Transcrição extensa demais para salvar.");
        }
      }
    }
  }

  if (job.clips !== undefined) {
    if (!Array.isArray(job.clips) || job.clips.length > 24) throw new RangeError("Quantidade de cortes inválida para salvar.");
    const clipIds = new Set<string>();
    for (const clip of job.clips) {
      if (clip === null || typeof clip !== "object" || Array.isArray(clip)) {
        throw new TypeError("Resultado de corte inválido.");
      }
      if (typeof clip.id === "string") {
        if (clipIds.has(clip.id)) throw new TypeError("Identificadores de cortes duplicados no trabalho.");
        clipIds.add(clip.id);
      }
      if (
        typeof clip.id !== "string" ||
        !clip.id.trim() ||
        clip.id.length > 128 ||
        typeof clip.title !== "string" ||
        !clip.title.trim() ||
        clip.title.length > 60 ||
        typeof clip.hook !== "string" ||
        clip.hook.length > 120 ||
        typeof clip.reason !== "string" ||
        !clip.reason.trim() ||
        clip.reason.length > 300 ||
        !Array.isArray(clip.hashtags) ||
        clip.hashtags.length < 3 ||
        clip.hashtags.length > 5 ||
        clip.hashtags.some((tag) => typeof tag !== "string" || !tag.trim() || tag.length > 40) ||
        !Number.isFinite(clip.score) ||
        clip.score < 0 ||
        clip.score > 100 ||
        !Number.isFinite(clip.start) ||
        !Number.isFinite(clip.end) ||
        clip.start < 0 ||
        clip.end - clip.start < 10 ||
        clip.end - clip.start > 90 ||
        clip.end > job.duration + 1 ||
        (clip.captions !== undefined && !validateCaptionCues(clip.captions)) ||
        (clip.captionStyle !== undefined && !validateCaptionStyle(clip.captionStyle))
      ) {
        throw new TypeError("Resultado de corte inválido.");
      }
    }
  }

  if (job.activeId && job.clips && !job.clips.some((clip) => clip.id === job.activeId)) {
    throw new TypeError("Corte selecionado não pertence ao trabalho.");
  }
  if (job.stage === "reviewing" && (!job.segments || !job.segments.length || !job.clips || !job.clips.length)) {
    throw new TypeError("O trabalho pronto precisa preservar transcrição e cortes.");
  }
  if ((job.stage === "finding" || job.stage === "reviewing") && (!job.segments || job.segments.length === 0)) {
    throw new TypeError("Esta etapa exige uma transcrição salva para retomada.");
  }
  if (job.status === "ready" && job.stage !== "reviewing") throw new TypeError("Estado pronto exige etapa de revisão.");
}

function openJobsDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador não oferece armazenamento local compatível."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        const store = request.result.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (settled) {
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Não foi possível abrir os trabalhos locais."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("Os trabalhos estão ocupados em outra aba. Feche as outras abas e tente novamente."));
    };
  });
}

function waitForTransaction(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Falha ao atualizar o trabalho."));
    transaction.onabort = () => reject(transaction.error ?? new Error("A atualização do trabalho foi cancelada."));
  });
}

export async function saveLocalJob(job: LocalJob): Promise<void> {
  validateLocalJob(job);
  const db = await openJobsDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(job);
    await waitForTransaction(transaction);
  } catch (error) {
    if (isStorageQuotaError(error)) {
      throw new Error("O armazenamento local está cheio. Exclua projetos antigos ou use um vídeo menor.");
    }
    throw error;
  } finally {
    db.close();
  }
}

export type LocalJobListResult = {
  jobs: LocalJob[];
  invalidCount: number;
};

/** Preserve malformed rows in IndexedDB while excluding them from resume actions. */
export function inspectLocalJobs(rows: unknown[]): LocalJobListResult {
  const jobs: LocalJob[] = [];
  let invalidCount = 0;

  for (const row of rows) {
    try {
      validateLocalJob(row as LocalJob);
      jobs.push(row as LocalJob);
    } catch {
      invalidCount += 1;
    }
  }

  jobs.sort((a, b) => b.updatedAt - a.updatedAt);
  return { jobs, invalidCount };
}

export async function listLocalJobsWithIssues(): Promise<LocalJobListResult> {
  const db = await openJobsDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const completed = waitForTransaction(transaction);
    const request = transaction.objectStore(STORE_NAME).getAll();
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result as unknown[]);
      request.onerror = () => reject(request.error ?? new Error("Não foi possível listar os trabalhos."));
    });
    await completed;
    return inspectLocalJobs(rows);
  } finally {
    db.close();
  }
}

export async function listLocalJobs(): Promise<LocalJob[]> {
  const result = await listLocalJobsWithIssues();
  return result.jobs;
}

export async function deleteLocalJob(id: string): Promise<void> {
  if (!id.trim()) throw new TypeError("Identificação do trabalho inválida.");
  const db = await openJobsDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    await waitForTransaction(transaction);
  } finally {
    db.close();
  }
}

/**
 * Run a checkpoint operation under an origin-wide exclusive Web Lock.
 * Web Locks are released automatically when a tab closes; unsupported
 * browsers fail closed instead of silently allowing cross-tab races.
 */
export async function withLocalJobLock<T>(jobId: string, task: () => Promise<T>): Promise<T> {
  if (typeof jobId !== "string" || !jobId.trim() || jobId.length > 128) {
    throw new TypeError("Identificação do trabalho inválida.");
  }
  if (typeof navigator === "undefined" || !navigator.locks?.request) {
    throw new Error("Este navegador não oferece proteção entre abas para retomar ou excluir esta análise. Use um navegador atualizado.");
  }
  return navigator.locks.request(
    `corta-ai-studio:local-job:${jobId}`,
    { mode: "exclusive", ifAvailable: true },
    async (lock) => {
      if (!lock) {
        throw new Error("Esta análise está em uso em outra aba. Feche a outra aba ou aguarde o processamento terminar.");
      }
      return task();
    },
  );
}

/** Avoid starting a second worker for a job already running in this tab. */
export function canResumeLocalJob(jobId: string, activeJobId: string | null, isProcessing: boolean): boolean {
  return !(isProcessing && activeJobId === jobId);
}

/** Prevent deleting a checkpoint while this tab can still write to it. */
export function canDeleteLocalJob(jobId: string, activeJobId: string | null, isProcessing: boolean): boolean {
  return !(isProcessing && activeJobId === jobId);
}
