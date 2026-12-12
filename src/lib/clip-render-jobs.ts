/**
 * Provider-neutral lifecycle contract for real clip rendering.
 *
 * This module is intentionally storage- and provider-free. A job can only be
 * marked completed after a non-empty video Blob has been produced and its
 * MIME/extension pair has been validated by the renderer.
 */
export type ClipRenderStatus = "queued" | "rendering" | "completed" | "failed" | "cancelled";

export type ClipRenderJob = {
  id: string;
  projectId: string;
  clipId: string;
  status: ClipRenderStatus;
  progress: number;
  createdAt: number;
  updatedAt: number;
  output: {
    blob: Blob;
    mimeType: "video/mp4" | "video/webm";
    extension: "mp4" | "webm";
    size: number;
  } | null;
  error: string | null;
};

export type ClipRenderOutput = {
  blob: Blob;
  mimeType: "video/mp4" | "video/webm";
  extension: "mp4" | "webm";
};

const TERMINAL_STATUSES = new Set<ClipRenderStatus>(["completed", "failed", "cancelled"]);

export function createClipRenderJob(input: {
  id: string;
  projectId: string;
  clipId: string;
  now?: number;
}): ClipRenderJob {
  for (const [name, value] of Object.entries({
    id: input.id,
    projectId: input.projectId,
    clipId: input.clipId,
  })) {
    if (typeof value !== "string" || !value.trim() || value.length > 128) {
      throw new TypeError(`${name} inválido para o trabalho de renderização.`);
    }
  }
  const now = input.now ?? Date.now();
  if (!Number.isSafeInteger(now) || now < 0) throw new RangeError("Data inválida para o trabalho de renderização.");
  return {
    id: input.id,
    projectId: input.projectId,
    clipId: input.clipId,
    status: "queued",
    progress: 0,
    createdAt: now,
    updatedAt: now,
    output: null,
    error: null,
  };
}

export function startClipRenderJob(job: ClipRenderJob, now = Date.now()): ClipRenderJob {
  assertJob(job);
  assertTimestamp(now, job.updatedAt);
  if (job.status !== "queued") throw new Error("Somente um trabalho na fila pode iniciar a renderização.");
  return { ...job, status: "rendering", progress: 0, updatedAt: now };
}

export function updateClipRenderProgress(job: ClipRenderJob, progress: number, now = Date.now()): ClipRenderJob {
  assertJob(job);
  assertTimestamp(now, job.updatedAt);
  if (job.status !== "rendering") throw new Error("O progresso só pode mudar durante a renderização.");
  if (!Number.isFinite(progress) || progress < job.progress || progress < 0 || progress > 100) {
    throw new RangeError("O progresso da renderização deve avançar de 0 a 100.");
  }
  return { ...job, progress, updatedAt: now };
}

export function completeClipRenderJob(job: ClipRenderJob, output: ClipRenderOutput, now = Date.now()): ClipRenderJob {
  assertJob(job);
  assertTimestamp(now, job.updatedAt);
  if (job.status !== "rendering") throw new Error("Somente um trabalho em renderização pode ser concluído.");
  if (!output || !(output.blob instanceof Blob) || output.blob.size <= 0) {
    throw new TypeError("A renderização não gerou um arquivo de vídeo válido.");
  }
  const expected = output.mimeType === "video/mp4" ? "mp4" : output.mimeType === "video/webm" ? "webm" : null;
  if (!expected || output.extension !== expected || output.blob.type !== output.mimeType) {
    throw new TypeError("O formato, MIME e extensão do arquivo renderizado não correspondem.");
  }
  return {
    ...job,
    status: "completed",
    progress: 100,
    updatedAt: now,
    output: { ...output, size: output.blob.size },
    error: null,
  };
}

export function failClipRenderJob(job: ClipRenderJob, message: string, now = Date.now()): ClipRenderJob {
  assertJob(job);
  assertTimestamp(now, job.updatedAt);
  if (TERMINAL_STATUSES.has(job.status)) throw new Error("O trabalho já foi encerrado.");
  if (typeof message !== "string" || !message.trim()) throw new TypeError("Informe o motivo da falha.");
  return { ...job, status: "failed", updatedAt: now, output: null, error: message.trim().slice(0, 500) };
}

export function cancelClipRenderJob(job: ClipRenderJob, now = Date.now()): ClipRenderJob {
  assertJob(job);
  assertTimestamp(now, job.updatedAt);
  if (TERMINAL_STATUSES.has(job.status)) throw new Error("O trabalho já foi encerrado.");
  return { ...job, status: "cancelled", updatedAt: now, output: null, error: null };
}

function assertTimestamp(now: number, previous: number): void {
  if (!Number.isSafeInteger(now) || now < previous) throw new RangeError("A data da atualização é inválida.");
}

function assertJob(job: ClipRenderJob): void {
  if (!job || typeof job !== "object" || !["queued", "rendering", "completed", "failed", "cancelled"].includes(job.status)) {
    throw new TypeError("Trabalho de renderização inválido.");
  }
}
