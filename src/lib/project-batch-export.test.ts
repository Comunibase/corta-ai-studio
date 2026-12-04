import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Clip } from "./clips";

const { exportClip, saveRenderedClip } = vi.hoisted(() => ({ exportClip: vi.fn(), saveRenderedClip: vi.fn() }));
vi.mock("./export-clip", () => ({
  exportClip: (...args: unknown[]) => exportClip(...args),
  createExportFileName: (title: string, ext: string) => `corta-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.${ext}`,
}));
vi.mock("./rendered-clip-storage", () => ({
  saveRenderedClip: (...args: unknown[]) => saveRenderedClip(...args),
}));

import { exportProjectClipsBatch } from "./project-batch-export";

const clip = (id: string, start: number, cropX: number): Clip => ({
  id, title: id, hook: "", start, end: start + 12, score: 90, reason: "", hashtags: [],
  cropX, captions: [], captionStyle: undefined,
});

describe("exportProjectClipsBatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    exportClip.mockResolvedValue({ blob: new Blob(["video"], { type: "video/mp4" }), ext: "mp4" });
    saveRenderedClip.mockResolvedValue(undefined);
  });

  it("renders each clip with its own editing settings and persists each output", async () => {
    const clips = [clip("first", 0, 20), clip("second", 20, 80)];
    const results = await exportProjectClipsBatch({
      projectId: "project-1", src: "blob:source", sourceFile: new Blob(["source"]),
      clips, words: [], resolution: 720,
    });

    expect(results.map((item) => item.status)).toEqual(["completed", "completed"]);
    expect(exportClip).toHaveBeenCalledTimes(2);
    expect(exportClip.mock.calls[0]?.[0]).toMatchObject({ start: 0, end: 12, cropX: 20, resolution: 720 });
    expect(exportClip.mock.calls[1]?.[0]).toMatchObject({ start: 20, end: 32, cropX: 80, resolution: 720 });
    expect(saveRenderedClip).toHaveBeenCalledTimes(2);
    expect(saveRenderedClip.mock.calls.map((call) => call[0].clipId)).toEqual(["first", "second"]);
    expect(saveRenderedClip.mock.calls.every((call) => call[0].projectId === "project-1")).toBe(true);
  });

  it("continues the batch after one clip fails and reports the failure", async () => {
    exportClip.mockRejectedValueOnce(new Error("decoder failed"));
    const results = await exportProjectClipsBatch({
      projectId: "project-2", src: "blob:source", sourceFile: new Blob(["source"]),
      clips: [clip("bad", 0, 50), clip("good", 12, 50)], words: [], resolution: 1080,
    });

    expect(results.map((item) => item.status)).toEqual(["failed", "completed"]);
    expect(results[0]?.error).toContain("decoder failed");
    expect(saveRenderedClip).toHaveBeenCalledTimes(1);
    expect(saveRenderedClip.mock.calls[0]?.[0].clipId).toBe("good");
  });

  it("rejects a missing source file or an empty project before rendering", async () => {
    const base = { projectId: "project-3", src: "blob:source", sourceFile: new Blob(["source"]), clips: [clip("one", 0, 50)], words: [], resolution: 720 as const };
    await expect(exportProjectClipsBatch({ ...base, sourceFile: new Blob([]) })).rejects.toThrow("arquivo de vídeo original");
    await expect(exportProjectClipsBatch({ ...base, clips: [] })).rejects.toThrow("não contém cortes");
    expect(exportClip).not.toHaveBeenCalled();
  });
});
