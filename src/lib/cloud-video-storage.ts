/**
 * Provider-neutral contract for private video object storage.
 *
 * This module deliberately does not create buckets, sign URLs, or contact a
 * storage provider. Those operations belong in authenticated server handlers.
 */
export const MAX_VIDEO_OBJECT_BYTES = 600 * 1024 * 1024;
export const MAX_VIDEO_DURATION_SECONDS = 30 * 60;
export const SINGLE_PUT_LIMIT_BYTES = 100 * 1024 * 1024;
export const MULTIPART_PART_BYTES = 16 * 1024 * 1024;
export const MULTIPART_MIN_PART_BYTES = 5 * 1024 * 1024;
export const MULTIPART_MAX_PARTS = 10_000;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ALLOWED_VIDEO_TYPES = new Set(["video/mp4", "video/webm", "video/quicktime"]);

function hasUnsafeFileNameCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (value[index] === "/" || code === 92 || code < 32 || code === 127) return true;
  }
  return false;
}

export type VideoUploadStrategy =
  | { kind: "single-put"; contentLength: number }
  | { kind: "multipart"; contentLength: number; partSize: number; partCount: number };

export type CloudVideoMetadata = {
  /** Must be derived from the authenticated server session, never trusted from request JSON. */
  ownerId: string;
  projectId: string;
  assetId: string;
  fileName: string;
  contentType: string;
  size: number;
  duration: number;
};

export function buildPrivateVideoObjectKey(ownerId: string, projectId: string, assetId: string): string {
  for (const [label, value] of [["ownerId", ownerId], ["projectId", projectId], ["assetId", assetId]] as const) {
    if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
      throw new TypeError(`${label} precisa ser um UUID válido.`);
    }
  }
  // Never use a client-provided filename in the object key.
  return `users/${ownerId.toLowerCase()}/projects/${projectId.toLowerCase()}/videos/${assetId.toLowerCase()}/source`;
}

export function planVideoUpload(size: number): VideoUploadStrategy {
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_VIDEO_OBJECT_BYTES) {
    throw new RangeError("O vídeo deve ter entre 1 byte e 600 MiB.");
  }
  if (size < SINGLE_PUT_LIMIT_BYTES) return { kind: "single-put", contentLength: size };

  const partCount = Math.ceil(size / MULTIPART_PART_BYTES);
  if (partCount > MULTIPART_MAX_PARTS || (partCount > 1 && MULTIPART_PART_BYTES < MULTIPART_MIN_PART_BYTES)) {
    throw new RangeError("Não foi possível dividir o vídeo em partes válidas para envio.");
  }
  return { kind: "multipart", contentLength: size, partSize: MULTIPART_PART_BYTES, partCount };
}

export function validateCloudVideoMetadata(metadata: CloudVideoMetadata): { objectKey: string; strategy: VideoUploadStrategy } {
  if (metadata === null || typeof metadata !== "object" || Array.isArray(metadata)) {
    throw new TypeError("Metadados do vídeo inválidos.");
  }
  const objectKey = buildPrivateVideoObjectKey(metadata.ownerId, metadata.projectId, metadata.assetId);
  if (typeof metadata.fileName !== "string" || !metadata.fileName.trim() ||
      metadata.fileName.length > 180 || hasUnsafeFileNameCharacters(metadata.fileName)) {
    throw new TypeError("Nome de arquivo inválido.");
  }
  if (typeof metadata.contentType !== "string" || !ALLOWED_VIDEO_TYPES.has(metadata.contentType.toLowerCase())) {
    throw new TypeError("Formato de vídeo não permitido.");
  }
  if (!Number.isFinite(metadata.duration) || metadata.duration <= 0 || metadata.duration > MAX_VIDEO_DURATION_SECONDS) {
    throw new RangeError("A duração do vídeo deve ser de até 30 minutos.");
  }
  return { objectKey, strategy: planVideoUpload(metadata.size) };
}


/**
 * Bind upload metadata to the authenticated owner resolved by the server.
 * The request body must never be used as the source of authenticatedOwnerId.
 */
export function validateCloudVideoMetadataForOwner(
  metadata: CloudVideoMetadata,
  authenticatedOwnerId: string,
): { objectKey: string; strategy: VideoUploadStrategy } {
  if (typeof authenticatedOwnerId !== "string" || !UUID_PATTERN.test(authenticatedOwnerId)) {
    throw new TypeError("Identidade autenticada inválida.");
  }
  const validated = validateCloudVideoMetadata(metadata);
  if (metadata.ownerId.toLowerCase() !== authenticatedOwnerId.toLowerCase()) {
    throw new TypeError("O vídeo não pertence à conta autenticada.");
  }
  return validated;
}

export type CloudUploadState = "initiated" | "uploading" | "completed" | "aborted" | "expired";

export type CloudVideoRecord = CloudVideoMetadata & {
  objectKey: string;
  state: CloudUploadState;
  createdAt: number;
  updatedAt: number;
  expiresAt: number | null;
  completedAt: number | null;
  deletedAt: number | null;
};

export type StorageQuota = {
  maxBytesPerUser: number;
  usedBytes: number;
  pendingBytes: number;
};

export type UploadPartRange = {
  partNumber: number;
  start: number;
  endExclusive: number;
  contentLength: number;
};

/**
 * Produces byte ranges for multipart requests. The last part may be smaller
 * than the provider's normal minimum part size.
 */
export function planMultipartPartRanges(size: number, partSize = MULTIPART_PART_BYTES): UploadPartRange[] {
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_VIDEO_OBJECT_BYTES) {
    throw new RangeError("Tamanho de vídeo inválido.");
  }
  if (!Number.isSafeInteger(partSize) || partSize < MULTIPART_MIN_PART_BYTES) {
    throw new RangeError("Cada parte deve ter pelo menos 5 MiB.");
  }
  const count = Math.ceil(size / partSize);
  if (count > MULTIPART_MAX_PARTS) throw new RangeError("O envio excede o limite de partes.");
  return Array.from({ length: count }, (_, index) => {
    const start = index * partSize;
    const endExclusive = Math.min(size, start + partSize);
    return { partNumber: index + 1, start, endExclusive, contentLength: endExclusive - start };
  });
}

/** Check a quota without allowing negative, unsafe, or non-finite accounting. */
export function assertStorageQuota(quota: StorageQuota, incomingBytes: number): void {
  if (quota === null || typeof quota !== "object" || Array.isArray(quota)) {
    throw new TypeError("Os dados da cota de armazenamento são inválidos.");
  }
  const values = [quota.maxBytesPerUser, quota.usedBytes, quota.pendingBytes, incomingBytes];
  if (values.some(value => !Number.isSafeInteger(value) || value < 0)) {
    throw new RangeError("Os valores da cota de armazenamento são inválidos.");
  }
  const totalBytes = quota.usedBytes + quota.pendingBytes + incomingBytes;
  if (!Number.isSafeInteger(totalBytes)) throw new RangeError("A soma da cota excede o limite numérico seguro.");
  if (totalBytes > quota.maxBytesPerUser) {
    throw new RangeError("Limite de armazenamento da conta atingido.");
  }
}

/**
 * Validate monotonic lifecycle timestamps and ensure a completed/deleted
 * record cannot be treated as an active upload.
 */
export function validateCloudVideoRecord(record: CloudVideoRecord): void {
  const { objectKey, strategy } = validateCloudVideoMetadata(record);
  if (!["initiated", "uploading", "completed", "aborted", "expired"].includes(record.state)) {
    throw new TypeError("Estado do upload inválido.");
  }
  if (record.objectKey !== objectKey) throw new TypeError("Chave do objeto não corresponde aos metadados.");
  const isValidTimestamp = (value: number): boolean => Number.isSafeInteger(value) && value > 0;
  if (!isValidTimestamp(record.createdAt) || !isValidTimestamp(record.updatedAt) ||
      record.updatedAt < record.createdAt) {
    throw new RangeError("Datas do projeto inválidas.");
  }
  if (record.expiresAt !== null &&
      (!isValidTimestamp(record.expiresAt) || record.expiresAt < record.createdAt)) {
    throw new RangeError("Expiração inválida.");
  }
  if (record.completedAt !== null &&
      (!isValidTimestamp(record.completedAt) || record.completedAt < record.createdAt)) {
    throw new RangeError("Conclusão inválida.");
  }
  if (record.deletedAt !== null &&
      (!isValidTimestamp(record.deletedAt) || record.deletedAt < record.createdAt || record.deletedAt > record.updatedAt)) {
    throw new RangeError("Exclusão inválida.");
  }
  if (record.state === "completed" && record.completedAt === null) {
    throw new TypeError("Um upload concluído precisa registrar completedAt.");
  }
  if (record.state !== "completed" && record.completedAt !== null) {
    throw new TypeError("Somente uploads concluídos podem registrar completedAt.");
  }
  if (record.completedAt !== null && record.completedAt > record.updatedAt) {
    throw new RangeError("A conclusão não pode ser posterior à última atualização.");
  }
  if (record.state === "completed" && record.completedAt !== record.updatedAt) {
    throw new RangeError("A conclusão deve coincidir com a atualização final do upload.");
  }
  if ((record.state === "aborted" || record.state === "expired") && record.deletedAt !== record.updatedAt) {
    throw new RangeError("A limpeza deve coincidir com a atualização final do upload.");
  }
  if (record.state === "completed" && record.expiresAt !== null && record.completedAt !== null && record.completedAt >= record.expiresAt) {
    throw new TypeError("Um upload não pode ser concluído após a expiração.");
  }
  if ((record.state === "aborted" || record.state === "expired") && record.deletedAt === null) {
    throw new TypeError("Uploads abortados ou expirados precisam registrar a limpeza do objeto.");
  }
  if (record.state === "expired" && (record.expiresAt === null || record.updatedAt < record.expiresAt)) {
    throw new TypeError("Um upload só pode expirar após a data de expiração definida.");
  }
  if (record.state === "completed" && record.deletedAt !== null) {
    throw new TypeError("Um vídeo concluído não pode estar marcado como excluído.");
  }
  if (record.deletedAt !== null && record.state !== "aborted" && record.state !== "expired") {
    throw new TypeError("Um objeto excluído deve estar abortado ou expirado.");
  }
  if (strategy.kind === "single-put" && record.state === "uploading") {
    // Single PUT is atomic: there is no persistent multipart progress state.
    throw new TypeError("Upload simples não possui estado multipart intermediário.");
  }
}


export type StoredVideoFacts = {
  objectKey: string;
  size: number;
  contentType: string;
};

/**
 * Verify provider-observed object facts before marking an upload complete.
 * Call this with server-side HEAD/complete-multipart results, never browser
 * claims. The storage adapter must also ensure the object is private.
 */
export function completeCloudVideoRecord(
  record: CloudVideoRecord,
  stored: StoredVideoFacts,
  at: number,
): CloudVideoRecord {
  validateCloudVideoRecord(record);
  if (stored === null || typeof stored !== "object" || Array.isArray(stored)) {
    throw new TypeError("Fatos do objeto armazenado inválidos.");
  }
  if (typeof stored.objectKey !== "string" || stored.objectKey !== record.objectKey) {
    throw new TypeError("O objeto armazenado não corresponde à chave do upload.");
  }
  if (!Number.isSafeInteger(stored.size) || stored.size !== record.size) {
    throw new RangeError("O tamanho do objeto armazenado não corresponde ao arquivo enviado.");
  }
  if (typeof stored.contentType !== "string" || stored.contentType.toLowerCase() !== record.contentType.toLowerCase()) {
    throw new TypeError("O formato do objeto armazenado não corresponde ao upload.");
  }
  return transitionCloudVideoRecord(record, "completed", at);
}


/**
 * Apply a valid state transition after the corresponding storage operation
 * has succeeded. In particular, aborted/expired transitions mean the object
 * or incomplete multipart upload has already been cleaned up.
 */
export function transitionCloudVideoRecord(
  record: CloudVideoRecord,
  nextState: CloudUploadState,
  at: number,
): CloudVideoRecord {
  validateCloudVideoRecord(record);
  if (!Number.isSafeInteger(at) || at < record.updatedAt) {
    throw new RangeError("A data da transição deve ser um timestamp inteiro seguro e não pode retroceder.");
  }
  if (nextState === record.state) throw new TypeError("O upload já está nesse estado.");
  if (nextState === "initiated") throw new TypeError("Um upload não pode retornar ao estado inicial.");
  if (["completed", "aborted", "expired"].includes(record.state)) {
    throw new TypeError("O estado final do upload não permite novas transições.");
  }
  if (!["initiated", "uploading", "completed", "aborted", "expired"].includes(nextState)) {
    throw new TypeError("Transição de estado inválida.");
  }

  const strategy = planVideoUpload(record.size);
  if (record.expiresAt !== null && at >= record.expiresAt && nextState !== "expired" && nextState !== "aborted") {
    throw new TypeError("Um upload expirado não pode continuar nem ser concluído.");
  }
  if (nextState === "uploading" && (record.state !== "initiated" || strategy.kind !== "multipart")) {
    throw new TypeError("Somente um multipart iniciado pode passar para uploading.");
  }
  if (nextState === "completed") {
    const canCompleteSingle = record.state === "initiated" && strategy.kind === "single-put";
    const canCompleteMultipart = record.state === "uploading" && strategy.kind === "multipart";
    if (!canCompleteSingle && !canCompleteMultipart) {
      throw new TypeError("O upload não está pronto para ser concluído.");
    }
  }
  if (nextState === "expired" && (record.expiresAt === null || at < record.expiresAt)) {
    throw new TypeError("O upload ainda não atingiu a data de expiração.");
  }
  if (nextState === "aborted" && record.state !== "initiated" && record.state !== "uploading") {
    throw new TypeError("Somente uploads ativos podem ser abortados.");
  }

  const next: CloudVideoRecord = {
    ...record,
    state: nextState,
    updatedAt: at,
    completedAt: nextState === "completed" ? at : null,
    deletedAt: nextState === "aborted" || nextState === "expired" ? at : null,
  };
  validateCloudVideoRecord(next);
  return next;
}
