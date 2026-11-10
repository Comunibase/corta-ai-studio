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
    if (value[index] === "/" || value[index] === "\\\\" || code < 32 || code === 127) return true;
  }
  return false;
}

export type VideoUploadStrategy =
  | { kind: "single-put"; contentLength: number }
  | { kind: "multipart"; contentLength: number; partSize: number; partCount: number };

export type CloudVideoMetadata = {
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
    if (!UUID_PATTERN.test(value)) throw new TypeError(`${label} precisa ser um UUID válido.`);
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
  const objectKey = buildPrivateVideoObjectKey(metadata.ownerId, metadata.projectId, metadata.assetId);
  if (!metadata.fileName.trim() || metadata.fileName.length > 180 || hasUnsafeFileNameCharacters(metadata.fileName)) {
    throw new TypeError("Nome de arquivo inválido.");
  }
  if (!ALLOWED_VIDEO_TYPES.has(metadata.contentType.toLowerCase())) {
    throw new TypeError("Formato de vídeo não permitido.");
  }
  if (!Number.isFinite(metadata.duration) || metadata.duration <= 0 || metadata.duration > MAX_VIDEO_DURATION_SECONDS) {
    throw new RangeError("A duração do vídeo deve ser de até 30 minutos.");
  }
  return { objectKey, strategy: planVideoUpload(metadata.size) };
}
