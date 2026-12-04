import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deleteRenderedClip,
  getRenderedClip,
  listRenderedClips,
  saveRenderedClip,
  validateRenderedClipAsset,
  type RenderedClipAsset,
} from "./rendered-clip-storage";

afterEach(() => vi.unstubAllGlobals());

const validAsset = (): RenderedClipAsset => {
  const blob = new Blob(["rendered video"], { type: "video/mp4" });
  return {
    id: "render-1",
    projectId: "project-1",
    clipId: "clip-1",
    fileName: "momento.mp4",
    mimeType: "video/mp4",
    extension: "mp4",
    blob,
    size: blob.size,
    createdAt: 1_000,
  };
};

describe("rendered clip asset validation", () => {
  it("accepts a non-empty video Blob with matching MIME and extension", () => {
    expect(() => validateRenderedClipAsset(validAsset())).not.toThrow();
  });

  it("rejects empty files and mismatched MIME/extension metadata", () => {
    const asset = validAsset();
    expect(() => validateRenderedClipAsset({ ...asset, blob: new Blob([], { type: "video/mp4" }), size: 0 })).toThrow(/vazio/i);
    expect(() => validateRenderedClipAsset({ ...asset, extension: "webm" })).toThrow(/não corresponde/i);
    expect(() => validateRenderedClipAsset({ ...asset, mimeType: "video/webm" as const })).toThrow(/não corresponde/i);
  });

  it("rejects unsafe identity, size and timestamp fields", () => {
    const asset = validAsset();
    expect(() => validateRenderedClipAsset({ ...asset, projectId: " " })).toThrow(/projectId inválido/i);
    expect(() => validateRenderedClipAsset({ ...asset, size: asset.size + 1 })).toThrow(/tamanho informado/i);
    expect(() => validateRenderedClipAsset({ ...asset, createdAt: Number.NaN })).toThrow(/Data do arquivo/i);
  });

  it("rejects files above the 2 GiB per-asset safety limit", () => {
    const asset = validAsset();
    const oversized = { ...asset, blob: { size: 2 * 1024 * 1024 * 1024 + 1 } as Blob };
    expect(() => validateRenderedClipAsset(oversized)).toThrow(/excede o limite local/i);
  });
});

describe("rendered clip storage availability", () => {
  it("returns a clear error when IndexedDB is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(saveRenderedClip(validAsset())).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(listRenderedClips("project-1")).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(getRenderedClip("render-1")).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(deleteRenderedClip("render-1")).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
  });
});
