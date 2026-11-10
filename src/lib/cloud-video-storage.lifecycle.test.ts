import { describe, expect, it } from "vitest";

import {
  MAX_VIDEO_OBJECT_BYTES,
  MULTIPART_PART_BYTES,
  assertStorageQuota,
  buildPrivateVideoObjectKey,
  planMultipartPartRanges,
  validateCloudVideoRecord,
  type CloudVideoRecord,
} from "./cloud-video-storage";

const base: CloudVideoRecord = {
  ownerId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  projectId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  assetId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  fileName: "video.mp4",
  contentType: "video/mp4",
  size: 1024,
  duration: 60,
  objectKey: buildPrivateVideoObjectKey(
    "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  ),
  state: "initiated",
  createdAt: 1_000,
  updatedAt: 1_000,
  expiresAt: null,
  completedAt: null,
  deletedAt: null,
};

describe("cloud video lifecycle and quota contracts", () => {
  it("plans contiguous multipart byte ranges with no gaps or overlap", () => {
    const size = MULTIPART_PART_BYTES * 2 + 123;
    const ranges = planMultipartPartRanges(size);
    expect(ranges).toHaveLength(3);
    expect(ranges[0]).toEqual({
      partNumber: 1,
      start: 0,
      endExclusive: MULTIPART_PART_BYTES,
      contentLength: MULTIPART_PART_BYTES,
    });
    expect(ranges[2]).toEqual({
      partNumber: 3,
      start: MULTIPART_PART_BYTES * 2,
      endExclusive: size,
      contentLength: 123,
    });
    expect(ranges.reduce((total, part) => total + part.contentLength, 0)).toBe(size);
    expect(ranges.every((part, index) => index === 0 || part.start === ranges[index - 1].endExclusive)).toBe(true);
  });

  it("rejects invalid ranges and excessive part counts", () => {
    expect(() => planMultipartPartRanges(0)).toThrow(/inválido/);
    expect(() => planMultipartPartRanges(1024, 1024)).toThrow(/5 MiB/);
    expect(() => planMultipartPartRanges(MAX_VIDEO_OBJECT_BYTES, 5 * 1024 * 1024)).not.toThrow();
  });

  it("accounts for completed and pending bytes against a user quota", () => {
    expect(() => assertStorageQuota({
      maxBytesPerUser: 1_000,
      usedBytes: 400,
      pendingBytes: 100,
    }, 500)).not.toThrow();
    expect(() => assertStorageQuota({
      maxBytesPerUser: 1_000,
      usedBytes: 400,
      pendingBytes: 100,
    }, 501)).toThrow(/Limite/);
    expect(() => assertStorageQuota({
      maxBytesPerUser: 1_000,
      usedBytes: -1,
      pendingBytes: 0,
    }, 1)).toThrow(/inválidos/);
  });

  it("accepts a consistent initiated record and rejects inconsistent lifecycle states", () => {
    expect(() => validateCloudVideoRecord(base)).not.toThrow();
    expect(() => validateCloudVideoRecord({
      ...base,
      objectKey: "users/someone-elses-object",
    })).toThrow(/Chave/);
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "completed",
    })).toThrow(/completedAt/);
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "aborted",
    })).toThrow(/limpeza/);
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "uploading",
    })).toThrow(/simples/);
  });

  it("only allows expiration after an explicit expiry timestamp", () => {
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "expired",
      deletedAt: 2_000,
      updatedAt: 2_000,
    })).toThrow(/data de expiração/);
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "expired",
      expiresAt: 1_500,
      deletedAt: 2_000,
      updatedAt: 2_000,
    })).not.toThrow();
  });

  it("requires a deletion timestamp for an aborted upload", () => {
    expect(() => validateCloudVideoRecord({
      ...base,
      state: "aborted",
      deletedAt: 1_500,
      updatedAt: 1_500,
    })).not.toThrow();
  });
});
