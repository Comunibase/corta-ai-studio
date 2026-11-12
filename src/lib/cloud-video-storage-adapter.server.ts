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
  expiresAt: number;
};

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
 * - enforce the TTL constants above, regardless of client input;
 * - validate part number, upload ID, object key, content length and MIME;
 * - never return credentials, provider errors, or raw SDK objects to clients;
 * - verify with HEAD after PUT/multipart completion before marking completed;
 * - make abort/delete idempotent and reconcile DB/provider state on retries;
 * - reserve and release quota transactionally outside this adapter.
 */
