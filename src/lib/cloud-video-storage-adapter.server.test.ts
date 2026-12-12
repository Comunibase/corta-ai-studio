import { describe, expect, it } from "vitest";

import {
  SIGNED_DOWNLOAD_URL_TTL_SECONDS,
  SIGNED_UPLOAD_URL_TTL_SECONDS,
  validateMultipartCompletionParts,
  validateSignedStorageUrl,
} from "./cloud-video-storage-adapter.server";

describe("private video storage adapter guards", () => {
  it("keeps upload and download URL lifetimes short", () => {
    expect(SIGNED_UPLOAD_URL_TTL_SECONDS).toBe(300);
    expect(SIGNED_DOWNLOAD_URL_TTL_SECONDS).toBe(120);
  });

  it("rejects upload URLs that exceed the five-minute lifetime", () => {
    const now = 1_000_000;
    const expiresAt = now + SIGNED_UPLOAD_URL_TTL_SECONDS * 1_000;
    const signed = { url: "https://storage.example/upload", expiresAt };

    expect(validateSignedStorageUrl(signed, now, SIGNED_UPLOAD_URL_TTL_SECONDS)).toEqual(signed);
    expect(() => validateSignedStorageUrl(
      { ...signed, expiresAt: expiresAt + 1 },
      now,
      SIGNED_UPLOAD_URL_TTL_SECONDS,
    )).toThrow(/validade/);
  });

  it("accepts HTTPS URLs only within the server-defined expiry window", () => {
    const now = 1_000_000;
    const signed = { url: "https://storage.example/object?signature=opaque", expiresAt: now + 120_000 };
    expect(validateSignedStorageUrl(signed, now)).toEqual(signed);
    expect(() => validateSignedStorageUrl({ ...signed, expiresAt: now + 120_001 }, now)).toThrow(/validade/);
    expect(() => validateSignedStorageUrl({ ...signed, expiresAt: now }, now)).toThrow(/validade/);
    expect(() => validateSignedStorageUrl({ ...signed, expiresAt: now - 1 }, now)).toThrow(/validade/);
  });

  it("rejects insecure or credential-bearing signed URLs", () => {
    const now = 1_000_000;
    const expiresAt = now + 60_000;
    expect(() => validateSignedStorageUrl({ url: "http://storage.example/object", expiresAt }, now)).toThrow(/HTTPS/);
    expect(() => validateSignedStorageUrl({ url: "https://user:pass@storage.example/object", expiresAt }, now)).toThrow(/HTTPS/);
    expect(() => validateSignedStorageUrl({ url: "not a URL", expiresAt }, now)).toThrow(/inválida/);
    expect(() => validateSignedStorageUrl(null as never, now)).toThrow(/inválida/);
    const arrayValue = Object.assign([], { url: "https://storage.example/object", expiresAt });
    expect(() => validateSignedStorageUrl(arrayValue as never, now)).toThrow(/inválida/);
  });

  it("rejects invalid server time and TTL values", () => {
    const signed = { url: "https://storage.example/object", expiresAt: 2_000 };
    expect(() => validateSignedStorageUrl(signed, Number.NaN)).toThrow(/validade/);
    expect(() => validateSignedStorageUrl(signed, -1)).toThrow(/validade/);
    expect(() => validateSignedStorageUrl(signed, 1_000, 0)).toThrow(/validade/);
    expect(() => validateSignedStorageUrl(signed, 1_000, Number.MAX_SAFE_INTEGER)).toThrow(/validade/);
  });

  it("accepts a complete, ordered multipart manifest", () => {
    const parts = [
      { partNumber: 1, etag: '"part-one"' },
      { partNumber: 2, etag: '"part-two"' },
      { partNumber: 3, etag: '"part-three"' },
    ];
    expect(validateMultipartCompletionParts(parts, 3)).toBe(parts);
  });

  it("rejects missing, duplicate, reordered or malformed multipart parts", () => {
    const parts = [
      { partNumber: 1, etag: '"part-one"' },
      { partNumber: 2, etag: '"part-two"' },
    ];
    expect(() => validateMultipartCompletionParts(parts, 3)).toThrow(/Manifesto/);
    expect(() => validateMultipartCompletionParts([
      parts[0]!,
      { partNumber: 1, etag: '"duplicate"' },
    ], 2)).toThrow(/únicas/);
    expect(() => validateMultipartCompletionParts([
      parts[1]!,
      parts[0]!,
    ], 2)).toThrow(/únicas/);
    expect(() => validateMultipartCompletionParts([
      parts[0]!,
      { partNumber: 2, etag: " " },
    ], 2)).toThrow(/ETag/);
    expect(() => validateMultipartCompletionParts(parts, 0)).toThrow(/Manifesto/);
    expect(() => validateMultipartCompletionParts(null as never, 2)).toThrow(/Manifesto/);
  });
});
