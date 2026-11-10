import { describe, expect, it } from "vitest";

import {
  MAX_VIDEO_OBJECT_BYTES,
  MULTIPART_PART_BYTES,
  SINGLE_PUT_LIMIT_BYTES,
  buildPrivateVideoObjectKey,
  planVideoUpload,
  validateCloudVideoMetadata,
} from "./cloud-video-storage";

const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const projectId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const assetId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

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
    const plan = planVideoUpload(SINGLE_PUT_LIMIT_BYTES);
    expect(plan).toEqual({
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
    const valid = {
      ownerId,
      projectId,
      assetId,
      fileName: "video.mp4",
      contentType: "video/mp4",
      size: 1024,
      duration: 60,
    };
    expect(validateCloudVideoMetadata(valid).objectKey).toContain(ownerId);
    expect(() => planVideoUpload(0)).toThrow(/600 MiB/);
    expect(() => planVideoUpload(MAX_VIDEO_OBJECT_BYTES + 1)).toThrow(/600 MiB/);
    expect(() => validateCloudVideoMetadata({ ...valid, contentType: "application/octet-stream" })).toThrow(/Formato/);
    expect(() => validateCloudVideoMetadata({ ...valid, duration: 1801 })).toThrow(/30 minutos/);
    expect(() => validateCloudVideoMetadata({ ...valid, fileName: "../private.mp4" })).toThrow(/Nome/);
  });
});
