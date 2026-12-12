/**
 * Server-only boundary for private video storage providers.
 *
 * This is a contract, not an implementation. It intentionally contains no
 * SDK import, credential access, network call, or route handler. The eventual
 * R2 adapter must be constructed only inside authenticated server code.
 */
import type { StoredVideoFacts } from "./cloud-video-storage";

export const SIGNED_UPLOAD_URL_TTL_SECONDS = 5 * 60;
export const SIGNED_DOWNLOAD_URL_TTL_SECONDS = 2 * 60;

export type StorageObjectAddress = {
  objectKey: string;
};

export type PutPrivateVideoInput = StorageObjectAddress & {
  body: ReadableStream<Uint8Array>;
  contentLength: number;
  contentType: string;
};

export type CreateMultipartVideoInput = StorageObjectAddress & {
  contentType: string;
};

export type MultipartVideoPart = {
  partNumber: number;
  etag: string;
};

export type CompleteMultipartVideoInput = StorageObjectAddress & {
  uploadId: string;
  parts: MultipartVideoPart[];
};

export type MultipartPartUrlInput = StorageObjectAddress & {
  uploadId: string;
  partNumber: number;
};

export type SignedStorageUrl = {
  url: string;
  /** Unix timestamp in milliseconds. */
  expiresAt: number;
};

/**
 * Validate a provider-generated URL before returning it to a browser.
 * The caller supplies server time; client clocks are never trusted.
 */
export function validateSignedStorageUrl(
  value: SignedStorageUrl,
  now = Date.now(),
  ttlSeconds = SIGNED_DOWNLOAD_URL_TTL_SECONDS,
): SignedStorageUrl {
  if (value === null || typeof value !== "object" || Array.isArray(value) || typeof value.url !== "string") {
    throw new TypeError("URL temporária de armazenamento inválida.");
  }
  let parsed: URL;
  try {
    parsed = new URL(value.url);
  } catch {
    throw new TypeError("URL temporária de armazenamento inválida.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || !parsed.hostname) {
    throw new TypeError("A URL temporária precisa usar HTTPS e não pode conter credenciais.");
  }
  const maximumExpiry = now + ttlSeconds * 1000;
  if (!Number.isSafeInteger(now) || now < 0 ||
      !Number.isSafeInteger(value.expiresAt) ||
      !Number.isSafeInteger(ttlSeconds) || ttlSeconds <= 0 ||
      !Number.isSafeInteger(maximumExpiry) ||
      value.expiresAt <= now || value.expiresAt > maximumExpiry) {
    throw new RangeError("A validade da URL temporária está fora do limite permitido.");
  }
  return value;
}

/** Require a contiguous, unique, ordered multipart manifest before completion. */
export function validateMultipartCompletionParts(
  parts: MultipartVideoPart[],
  expectedPartCount: number,
): MultipartVideoPart[] {
  if (!Array.isArray(parts) || !Number.isSafeInteger(expectedPartCount) ||
      expectedPartCount < 1 || expectedPartCount > 10_000 ||
      parts.length !== expectedPartCount) {
    throw new TypeError("Manifesto de partes multipart inválido.");
  }
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (part === null || typeof part !== "object" ||
        part.partNumber !== index + 1 ||
        typeof part.etag !== "string" || !part.etag.trim() || part.etag.length > 256) {
      throw new TypeError("As partes multipart devem ser únicas, ordenadas e possuir ETag válido.");
    }
  }
  return parts;
}

export type PrivateVideoStorageAdapter = {
  /** Creates a private object using a server-side stream. */
  putObject(input: PutPrivateVideoInput): Promise<void>;

  /** Starts a multipart upload; the provider upload ID stays server-side. */
  createMultipartUpload(input: CreateMultipartVideoInput): Promise<{ uploadId: string }>;

  /** Returns a short-lived URL for exactly one validated multipart part. */
  signUploadPart(input: MultipartPartUrlInput): Promise<SignedStorageUrl>;

  /** Completes multipart upload and returns provider-observed object facts. */
  completeMultipartUpload(input: CompleteMultipartVideoInput): Promise<StoredVideoFacts>;

  /** Reads provider-observed facts; never trust client-reported size or MIME. */
  headObject(input: StorageObjectAddress): Promise<StoredVideoFacts | null>;

  /** Returns a short-lived URL for a private object after owner authorization. */
  signDownload(input: StorageObjectAddress): Promise<SignedStorageUrl>;

  /** Deletes the object after the database lifecycle transition is authorized. */
  deleteObject(input: StorageObjectAddress): Promise<void>;

  /** Aborts an incomplete multipart upload and releases provider-side parts. */
  abortMultipartUpload(input: StorageObjectAddress & { uploadId: string }): Promise<void>;
};

/**
 * Required implementation invariants:
 * - bucket/object ACL remains private; never enable public access;
 * - derive objectKey on the server from the authenticated owner and UUIDs;
 * - validate signed URL expiry with validateSignedStorageUrl before returning;
 * - validate multipart manifests before calling provider completion;
 * - validate part number, upload ID, object key, content length and MIME;
 * - never return credentials, provider errors, or raw SDK objects to clients;
 * - verify with HEAD after PUT/multipart completion before marking completed;
 * - make abort/delete idempotent and reconcile DB/provider state on retries;
 * - reserve and release quota transactionally outside this adapter.
 */
