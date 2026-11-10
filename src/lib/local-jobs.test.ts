import { afterEach, describe, expect, it, vi } from "vitest";

import { deleteLocalJob, listLocalJobs, saveLocalJob, type LocalJob } from "./local-jobs";

afterEach(() => vi.unstubAllGlobals());

function makeJob(overrides: Partial<LocalJob> = {}): LocalJob {
  const now = Date.now();
  return {
    id: "job-1",
    fileName: "video.mp4",
    file: new Blob([new Uint8Array([1, 2, 3])], { type: "video/mp4" }),
    duration: 60,
    goal: "",
    stage: "decoding",
    status: "processing",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("local resumable jobs", () => {
  it("reports when IndexedDB is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(listLocalJobs()).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(deleteLocalJob("job-1")).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(saveLocalJob(makeJob())).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
  });

  it("rejects invalid duration, empty files and excessive transcript size", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(saveLocalJob(makeJob({ duration: Number.NaN }))).rejects.toThrow("Duração inválida");
    await expect(saveLocalJob(makeJob({ file: new Blob() }))).rejects.toThrow("Arquivo do trabalho inválido");
    await expect(saveLocalJob(makeJob({ segments: Array.from({ length: 401 }, () => ({ start: 0, end: 1, text: "x" })) }))).rejects.toThrow("Transcrição extensa");
  });
});
