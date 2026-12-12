import { describe, expect, it } from "vitest";

import {
  MAX_VIDEO_OBJECT_BYTES,
  MULTIPART_PART_BYTES,
  SINGLE_PUT_LIMIT_BYTES,
  assertStorageQuota,
  buildPrivateVideoObjectKey,
  completeCloudVideoRecord,
  planMultipartPartRanges,
  planVideoUpload,
  transitionCloudVideoRecord,
  validateCloudVideoMetadata,
  validateCloudVideoMetadataForOwner,
  validateCloudVideoRecord,
} from "./cloud-video-storage";

const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const metadata = {
  ownerId,
  projectId,
  assetId,
  fileName: "video.mp4",
  contentType: "video/mp4",
  size: 1024,
  duration: 60,
};

function record(size = metadata.size, expiresAt: number | null = 10_000) {
  const value = { ...metadata, size };
  return {
    ...value,
    objectKey: buildPrivateVideoObjectKey(ownerId, projectId, assetId),
    state: "initiated" as const,
    createdAt: 1_000,
    updatedAt: 1_000,
    expiresAt,
    completedAt: null,
    deletedAt: null,
  };
}

describe("private cloud video storage contract", () => {
  it("creates opaque owner-scoped keys without user filenames", () => {
    expect(buildPrivateVideoObjectKey(ownerId, projectId, assetId)).toBe(
      `users/${ownerId}/projects/${projectId}/videos/${assetId}/source`,
    );
    expect(buildPrivateVideoObjectKey(ownerId, projectId, assetId)).not.toContain("video.mp4");
    expect(() => buildPrivateVideoObjectKey("../owner", projectId, assetId)).toThrow(/UUID/);
  });

  it("uses a single PUT below 100 MiB and multipart at or above the threshold", () => {
    expect(planVideoUpload(SINGLE_PUT_LIMIT_BYTES - 1)).toEqual({
      kind: "single-put",
      contentLength: SINGLE_PUT_LIMIT_BYTES - 1,
    });
    expect(planVideoUpload(SINGLE_PUT_LIMIT_BYTES)).toEqual({
      kind: "multipart",
      contentLength: SINGLE_PUT_LIMIT_BYTES,
      partSize: MULTIPART_PART_BYTES,
      partCount: 7,
    });
  });

  it("plans the 600 MiB product maximum within multipart limits", () => {
    const plan = planVideoUpload(MAX_VIDEO_OBJECT_BYTES);
    expect(plan.kind).toBe("multipart");
    if (plan.kind === "multipart") {
      expect(plan.partCount).toBe(38);
      expect(plan.partCount).toBeLessThanOrEqual(10_000);
    }
  });

  it("rejects invalid sizes, formats, durations and unsafe filenames", () => {
    expect(validateCloudVideoMetadata(metadata).objectKey).toContain(ownerId);
    expect(() => planVideoUpload(0)).toThrow(/600 MiB/);
    expect(() => planVideoUpload(MAX_VIDEO_OBJECT_BYTES + 1)).toThrow(/600 MiB/);
    expect(() => validateCloudVideoMetadata({ ...metadata, contentType: "application/octet-stream" })).toThrow(/Formato/);
    expect(() => validateCloudVideoMetadata({ ...metadata, duration: 1801 })).toThrow(/30 minutos/);
    expect(() => validateCloudVideoMetadata({ ...metadata, fileName: "../private.mp4" })).toThrow(/Nome/);
  });

  it("binds object ownership to the authenticated server identity", () => {
    expect(validateCloudVideoMetadataForOwner(metadata, ownerId).objectKey).toContain(ownerId);
    expect(() => validateCloudVideoMetadataForOwner(metadata, projectId)).toThrow(/não pertence/);
    expect(() => validateCloudVideoMetadataForOwner(metadata, "not-a-uuid")).toThrow(/autenticada/);
    expect(() => validateCloudVideoMetadataForOwner({ ...metadata, ownerId: projectId }, ownerId)).toThrow(/não pertence/);
  });

  it("rejects malformed runtime metadata before reading string fields", () => {
    expect(() => validateCloudVideoMetadata(null as never)).toThrow(/Metadados/);
    expect(() => validateCloudVideoMetadata({ ...metadata, fileName: 42 } as never)).toThrow(/Nome/);
    expect(() => validateCloudVideoMetadata({ ...metadata, contentType: 42 } as never)).toThrow(/Formato/);
    expect(() => validateCloudVideoMetadata({ ...metadata, ownerId: 42 } as never)).toThrow(/UUID/);
    expect(() => buildPrivateVideoObjectKey(42 as never, projectId, assetId)).toThrow(/UUID/);
  });

  it("creates contiguous multipart byte ranges with exact coverage", () => {
    const size = MULTIPART_PART_BYTES * 2 + 123;
    const ranges = planMultipartPartRanges(size);
    expect(ranges).toHaveLength(3);
    expect(ranges[0]).toMatchObject({ partNumber: 1, start: 0, endExclusive: MULTIPART_PART_BYTES });
    expect(ranges[1]).toMatchObject({ partNumber: 2, start: MULTIPART_PART_BYTES, endExclusive: MULTIPART_PART_BYTES * 2 });
    expect(ranges[2]).toMatchObject({
      partNumber: 3,
      start: MULTIPART_PART_BYTES * 2,
      endExclusive: size,
      contentLength: 123,
    });
    expect(ranges.reduce((total, part) => total + part.contentLength, 0)).toBe(size);
  });

  it("rejects invalid multipart ranges and quota accounting", () => {
    expect(() => planMultipartPartRanges(0)).toThrow(/inválido/);
    expect(() => planMultipartPartRanges(10_000_000, 1)).toThrow(/5 MiB/);
    expect(() => assertStorageQuota({ maxBytesPerUser: 100, usedBytes: 40, pendingBytes: 20 }, 40)).not.toThrow();
    expect(() => assertStorageQuota({ maxBytesPerUser: 100, usedBytes: 40, pendingBytes: 20 }, 41)).toThrow(/Limite/);
    expect(() => assertStorageQuota({ maxBytesPerUser: 100, usedBytes: -1, pendingBytes: 0 }, 1)).toThrow(/inválidos/);
  });

  it("rejects malformed quota objects before reading their fields", () => {
    expect(() => assertStorageQuota(null as never, 1)).toThrow(/dados da cota/);
    expect(() => assertStorageQuota([] as never, 1)).toThrow(/dados da cota/);
  });

  it("rejects fractional, unsafe and overflowing quota accounting", () => {
    expect(() => assertStorageQuota({ maxBytesPerUser: 100, usedBytes: 1.5, pendingBytes: 0 }, 1)).toThrow(/inválidos/);
    expect(() => assertStorageQuota({ maxBytesPerUser: 100, usedBytes: 0, pendingBytes: 0 }, -1)).toThrow(/inválidos/);
    expect(() => assertStorageQuota({ maxBytesPerUser: Number.MAX_SAFE_INTEGER, usedBytes: Number.MAX_SAFE_INTEGER, pendingBytes: 1 }, 0)).toThrow(/seguro/);
    expect(() => assertStorageQuota({ maxBytesPerUser: -1, usedBytes: 0, pendingBytes: 0 }, 0)).toThrow(/inválidos/);
  });

  it("requires server-observed object facts before completing an upload", () => {
    const initial = record();
    const stored = { objectKey: initial.objectKey, size: initial.size, contentType: initial.contentType };
    expect(completeCloudVideoRecord(initial, stored, 2_000)).toMatchObject({
      state: "completed",
      completedAt: 2_000,
    });
    expect(() => completeCloudVideoRecord(initial, { ...stored, objectKey: "other-key" }, 2_000)).toThrow(/chave/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, size: stored.size + 1 }, 2_000)).toThrow(/tamanho/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, contentType: "video/webm" }, 2_000)).toThrow(/formato/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, size: Number.NaN }, 2_000)).toThrow(/tamanho/);
    expect(() => completeCloudVideoRecord(initial, null as never, 2_000)).toThrow(/Fatos/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, objectKey: 42 } as never, 2_000)).toThrow(/chave/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, contentType: 42 } as never, 2_000)).toThrow(/formato/);
    expect(() => completeCloudVideoRecord(initial, { ...stored, size: "1024" } as never, 2_000)).toThrow(/tamanho/);
    expect(() => completeCloudVideoRecord(initial, stored, Number.NaN)).toThrow(/data/);
  });

  it("rejects null and malformed lifecycle records at runtime", () => {
    expect(() => validateCloudVideoRecord(null as never)).toThrow(/Metadados/);
    expect(() => validateCloudVideoRecord({ ...record(), state: "unknown" as never })).toThrow(/Estado/);
  });

  it("validates and completes an atomic single PUT", () => {
    const initial = record();
    expect(validateCloudVideoRecord(initial)).toBeUndefined();
    const completed = transitionCloudVideoRecord(initial, "completed", 2_000);
    expect(completed).toMatchObject({ state: "completed", completedAt: 2_000, deletedAt: null });
    expect(() => transitionCloudVideoRecord(completed, "aborted", 3_000)).toThrow(/final/);
  });

  it("requires multipart initiation before progress and completion", () => {
    const initial = record(SINGLE_PUT_LIMIT_BYTES);
    expect(() => transitionCloudVideoRecord(initial, "completed", 2_000)).toThrow(/pronto/);
    const uploading = transitionCloudVideoRecord(initial, "uploading", 2_000);
    expect(uploading.state).toBe("uploading");
    expect(transitionCloudVideoRecord(uploading, "completed", 3_000).completedAt).toBe(3_000);
  });

  it("cleans up aborted and expired records and rejects invalid transitions", () => {
    const initial = record(SINGLE_PUT_LIMIT_BYTES);
    const aborted = transitionCloudVideoRecord(initial, "aborted", 2_000);
    expect(aborted).toMatchObject({ state: "aborted", deletedAt: 2_000 });
    expect(() => transitionCloudVideoRecord(initial, "expired", 2_000)).toThrow(/data de expiração/);
    const expired = transitionCloudVideoRecord(initial, "expired", 10_000);
    expect(expired).toMatchObject({ state: "expired", deletedAt: 10_000 });
    expect(() => transitionCloudVideoRecord(expired, "uploading", 11_000)).toThrow(/final/);
    expect(() => transitionCloudVideoRecord(initial, "uploading", 10_000)).toThrow(/upload expirado/);
    expect(() => transitionCloudVideoRecord(initial, "initiated", 2_000)).toThrow(/nesse estado/);
  });

  it("rejects fractional, non-finite and unsafe transition timestamps", () => {
    const initial = record();
    expect(() => transitionCloudVideoRecord(initial, "completed", 2_000.5)).toThrow(/timestamp inteiro seguro/);
    expect(() => transitionCloudVideoRecord(initial, "completed", Number.NaN)).toThrow(/timestamp inteiro seguro/);
    expect(() => transitionCloudVideoRecord(initial, "completed", Number.POSITIVE_INFINITY)).toThrow(/timestamp inteiro seguro/);
    expect(() => transitionCloudVideoRecord(initial, "completed", Number.MAX_SAFE_INTEGER + 1)).toThrow(/timestamp inteiro seguro/);
    expect(() => transitionCloudVideoRecord(initial, "completed", 999)).toThrow(/timestamp inteiro seguro/);
  });

  it("rejects fractional and unsafe lifecycle timestamps", () => {
    const initial = record();
    expect(() => validateCloudVideoRecord({ ...initial, createdAt: 1_000.5 } as never)).toThrow(/Datas/);
    expect(() => validateCloudVideoRecord({ ...initial, updatedAt: Number.MAX_SAFE_INTEGER + 1 } as never)).toThrow(/Datas/);
    expect(() => validateCloudVideoRecord({ ...initial, expiresAt: 1_000.5 } as never)).toThrow(/Expiração/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "completed",
      completedAt: 2_000.5,
      updatedAt: 2_001,
    } as never)).toThrow(/Conclusão/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "aborted",
      updatedAt: 2_000,
      deletedAt: 1_999.5,
    } as never)).toThrow(/Exclusão/);
  });

  it("rejects inconsistent terminal timestamps and deleted completed records", () => {
    const initial = record();
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "completed",
      completedAt: null,
    })).toThrow(/completedAt/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "completed",
      completedAt: 2_000,
      updatedAt: 2_000,
      deletedAt: 2_000,
    })).toThrow(/excluído/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "completed",
      completedAt: 2_000,
      updatedAt: 2_001,
    })).toThrow(/coincidir com a atualização final/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "aborted",
      updatedAt: 2_001,
      deletedAt: 2_000,
    })).toThrow(/limpeza deve coincidir/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "expired",
      expiresAt: 10_000,
      updatedAt: 10_001,
      deletedAt: 10_000,
    })).toThrow(/limpeza deve coincidir/);
    expect(() => validateCloudVideoRecord({ ...initial, updatedAt: 999 })).toThrow(/Datas/);
    expect(() => validateCloudVideoRecord({
      ...initial,
      state: "completed",
      completedAt: 10_000,
      updatedAt: 10_000,
    })).toThrow(/após a expiração/);
  });
});
