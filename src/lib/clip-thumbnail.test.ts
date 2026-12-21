import { describe, expect, it } from "vitest";

import { captureClipThumbnail } from "./clip-thumbnail";

describe("captureClipThumbnail input validation", () => {
  it("rejects a negative time before using browser media APIs", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(captureClipThumbnail(file, -1)).rejects.toThrow(RangeError);
  });

  it("rejects a non-numeric time", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(captureClipThumbnail(file, Number.NaN)).rejects.toThrow(
      RangeError,
    );
  });

  it("rejects invalid output width", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(
      captureClipThumbnail(file, 1, { width: 0 }),
    ).rejects.toThrow(RangeError);
  });

  it("rejects invalid JPEG quality", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(
      captureClipThumbnail(file, 1, { quality: 2 }),
    ).rejects.toThrow(RangeError);
  });

  it("rejects non-video files", async () => {
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(captureClipThumbnail(file, 1)).rejects.toThrow(TypeError);
  });
});
