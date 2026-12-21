import { describe, expect, it } from "vitest";
import {
  cancelClipRenderJob,
  completeClipRenderJob,
  createClipRenderJob,
  failClipRenderJob,
  startClipRenderJob,
  updateClipRenderProgress,
} from "./clip-render-jobs";

const input = { id: "job-1", projectId: "project-1", clipId: "clip-1", now: 1_000 };

describe("clip render job lifecycle", () => {
  it("creates a queued job without claiming that a file exists", () => {
    const job = createClipRenderJob(input);
    expect(job).toMatchObject({ status: "queued", progress: 0, output: null, error: null });
  });

  it("requires the queued -> rendering -> completed path and a real typed Blob", () => {
    const queued = createClipRenderJob(input);
    const rendering = startClipRenderJob(queued, 1_100);
    const progressing = updateClipRenderProgress(rendering, 65, 1_200);
    const blob = new Blob(["video bytes"], { type: "video/mp4" });
    const completed = completeClipRenderJob(progressing, {
      blob, mimeType: "video/mp4", extension: "mp4",
    }, 1_300);
    expect(completed).toMatchObject({
      status: "completed", progress: 100, output: { mimeType: "video/mp4", extension: "mp4", size: blob.size },
      error: null,
    });
  });

  it("rejects completion without a non-empty Blob or with mismatched file metadata", () => {
    const rendering = startClipRenderJob(createClipRenderJob(input), 1_100);
    expect(() => completeClipRenderJob(rendering, {
      blob: new Blob([], { type: "video/mp4" }), mimeType: "video/mp4", extension: "mp4",
    }, 1_200)).toThrow(/arquivo de vídeo válido/i);
    expect(() => completeClipRenderJob(rendering, {
      blob: new Blob(["bytes"], { type: "video/webm" }), mimeType: "video/webm", extension: "mp4",
    }, 1_200)).toThrow(/não correspondem/i);
  });

  it("rejects progress regressions, invalid ranges and updates outside rendering", () => {
    const queued = createClipRenderJob(input);
    expect(() => updateClipRenderProgress(queued, 10, 1_100)).toThrow(/durante a renderização/i);
    const rendering = startClipRenderJob(queued, 1_100);
    const progressed = updateClipRenderProgress(rendering, 50, 1_200);
    expect(() => updateClipRenderProgress(progressed, 40, 1_300)).toThrow(/avançar/i);
    expect(() => updateClipRenderProgress(progressed, 101, 1_300)).toThrow(/avançar/i);
  });

  it("keeps failed and cancelled jobs without output and makes terminal states immutable", () => {
    const rendering = startClipRenderJob(createClipRenderJob(input), 1_100);
    const failed = failClipRenderJob(rendering, "Falha de codec", 1_200);
    expect(failed).toMatchObject({ status: "failed", output: null, error: "Falha de codec" });
    expect(() => cancelClipRenderJob(failed, 1_300)).toThrow(/encerrado/i);
    const cancelled = cancelClipRenderJob(rendering, 1_200);
    expect(cancelled).toMatchObject({ status: "cancelled", output: null });
  });

  it("rejects invalid identities and timestamps", () => {
    expect(() => createClipRenderJob({ ...input, clipId: " " })).toThrow(/clipId inválido/i);
    expect(() => createClipRenderJob({ ...input, now: -1 })).toThrow(/Data inválida/i);
    expect(() => startClipRenderJob(createClipRenderJob(input), 999)).toThrow(/data da atualização/i);
  });
});
