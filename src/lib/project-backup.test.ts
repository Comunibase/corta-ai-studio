import { describe, expect, it } from "vitest";
import { exportLocalProjectBackup, importLocalProjectBackup } from "./project-backup";
import type { LocalProject } from "./local-projects";
const readBlobText = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result ?? ""));
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});

const validProject = (): LocalProject => ({
  id: "project-1", name: "Projeto para backup", fileName: "original.mp4",
  file: new Blob(["original-video"], { type: "video/mp4" }), duration: 60, goal: "Vídeo de teste",
  segments: [{ start: 1, end: 3, text: "Uma fala" }],
  clips: [{ id: "clip-1", title: "Momento marcante", hook: "Preste atenção", start: 5, end: 25, score: 90, reason: "Trecho completo", hashtags: ["#corte", "#video", "#dica"], cameraAngles: [{ id: "camera-b", name: "Câmera B", file: new Blob(["camera-video"], { type: "video/webm" }), syncOffset: -1.5 }] }],
  activeId: "clip-1", updatedAt: 1_800_000_000_000,
});
describe("portable local project backups", () => {
  it("round-trips metadata, original video and nested camera media", async () => {
    const original = validProject();
    const restored = await importLocalProjectBackup(exportLocalProjectBackup(original));
    expect(restored.id).toBe(original.id);
    expect(restored.name).toBe(original.name);
    expect(restored.segments).toEqual(original.segments);
    expect(restored.file?.size).toBe(original.file?.size);
    expect(restored.file?.type).toBe("video/mp4");
    expect(await readBlobText(restored.file!)).toBe("original-video");
    const restoredCamera = restored.clips[0]?.cameraAngles?.[0]?.file;
    expect(restoredCamera?.size).toBe(12);
    expect(restoredCamera?.type).toBe("video/webm");
    expect(await readBlobText(restoredCamera!)).toBe("camera-video");
    expect(restored.clips[0]?.cameraAngles?.[0]?.syncOffset).toBe(-1.5);
  });
  it("supports YouTube-only projects without embedded media", async () => {
    const youtube: LocalProject = { id: "youtube-1", name: "YouTube", fileName: "YouTube · abc123DEF_-", sourceType: "youtube", sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-", duration: 0, goal: "", segments: [], clips: [], activeId: null, updatedAt: 1_800_000_000_000 };
    const restored = await importLocalProjectBackup(exportLocalProjectBackup(youtube));
    expect(restored.sourceUrl).toBe(youtube.sourceUrl);
    expect(restored.file).toBeUndefined();
  });
  it("rejects unknown formats, invalid snapshots and truncated media", async () => {
    await expect(importLocalProjectBackup(new Blob(["not a backup"]))).rejects.toThrow("não é um backup");
    expect(() => exportLocalProjectBackup({ ...validProject(), name: "" })).toThrow("Identificação do projeto inválida");
    const archive = exportLocalProjectBackup(validProject());
    await expect(importLocalProjectBackup(archive.slice(0, archive.size - 1))).rejects.toThrow("não corresponde");
  });
});
