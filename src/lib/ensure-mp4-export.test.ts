import { describe, expect, it } from "vitest";

import { ensureMp4Export } from "./ensure-mp4-export";

describe("ensureMp4Export", () => {
  it("preserves an existing MP4 without re-encoding", async () => {
    const source = new Blob(["valid-mp4-placeholder"], { type: "video/mp4" });
    await expect(ensureMp4Export(source)).resolves.toBe(source);
  });

  it("rejects an empty render result", async () => {
    await expect(ensureMp4Export(new Blob([], { type: "video/webm" })))
      .rejects.toThrow("A renderização não produziu um arquivo válido.");
  });

  it("rejects unsupported temporary containers instead of mislabeling them as MP4", async () => {
    await expect(ensureMp4Export(new Blob(["audio"], { type: "audio/webm" })))
      .rejects.toThrow("O formato temporário da renderização não pode ser convertido para MP4.");
  });

  it("honors cancellation before conversion starts", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(ensureMp4Export(new Blob(["video"], { type: "video/webm" }), { signal: controller.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
  });
});
