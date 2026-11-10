import { describe, expect, it } from "vitest";

import { captureVideoFrames } from "./video-frames";

describe("captureVideoFrames input validation", () => {
  it("rejects an empty file before using browser media APIs", async () => {
    const file = new File([], "empty.mp4", { type: "video/mp4" });
    await expect(captureVideoFrames(file, 10)).rejects.toThrow("Selecione um arquivo de vídeo válido.");
  });

  it("rejects non-video files", async () => {
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    await expect(captureVideoFrames(file, 10)).rejects.toThrow("Selecione um arquivo de vídeo válido.");
  });

  it("rejects invalid output dimensions", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(captureVideoFrames(file, 10, { maxWidth: 32 })).rejects.toThrow(RangeError);
  });

  it("rejects invalid JPEG quality", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(captureVideoFrames(file, 10, { quality: 1 })).rejects.toThrow(RangeError);
  });

  it("rejects invalid memory budgets", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    await expect(captureVideoFrames(file, 10, { maxTotalBytes: 512 })).rejects.toThrow(RangeError);
  });

  it("honors cancellation before creating media elements", async () => {
    const file = new File(["video"], "clip.mp4", { type: "video/mp4" });
    const controller = new AbortController();
    controller.abort();
    await expect(captureVideoFrames(file, 10, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
