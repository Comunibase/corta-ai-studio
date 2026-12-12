import { describe, expect, it } from "vitest";
import { exportLocalProjectBackup, importLocalProjectBackup } from "./project-backup";
import type { LocalProject } from "./local-projects";
const readBlobText = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result ?? ""));
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});

async function addOrphanMediaEntry(archive: Blob): Promise<Blob> {
  const prefix = await readBlobText(archive.slice(0, 12));
  const headerLength = Number.parseInt(prefix.slice(4), 16);
  const header = JSON.parse(await readBlobText(archive.slice(12, 12 + headerLength))) as {
    blobs: Array<{ size: number; type: string }>;
  };
  header.blobs.push({ size: 4, type: "application/octet-stream" });
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const nextPrefix = new TextEncoder().encode(`CORT${headerBytes.byteLength.toString(16).padStart(8, "0")}`);
  return new Blob([
    nextPrefix,
    headerBytes,
    archive.slice(12 + headerLength),
    new Blob(["junk"]),
  ], { type: "application/x-corta-project" });
}



async function rewriteBackupHeader(
  archive: Blob,
  mutate: (header: { project: unknown; blobs: Array<{ size: number; type: string }> }) => void,
): Promise<Blob> {
  const prefix = await readBlobText(archive.slice(0, 12));
  const headerLength = Number.parseInt(prefix.slice(4), 16);
  const header = JSON.parse(await readBlobText(archive.slice(12, 12 + headerLength))) as {
    project: unknown;
    blobs: Array<{ size: number; type: string }>;
  };
  mutate(header);
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const nextPrefix = new TextEncoder().encode(`CORT${headerBytes.byteLength.toString(16).padStart(8, "0")}`);
  return new Blob([nextPrefix, headerBytes, archive.slice(12 + headerLength)], {
    type: "application/x-corta-project",
  });
}

function collectBlobReferenceIndexes(value: unknown, indexes: number[] = []): number[] {
  if (Array.isArray(value)) {
    for (const item of value) collectBlobReferenceIndexes(item, indexes);
  } else if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (Object.prototype.hasOwnProperty.call(record, "__cortaAiBlobRef")) {
      indexes.push(record["__cortaAiBlobRef"] as number);
    } else {
      for (const child of Object.values(record)) collectBlobReferenceIndexes(child, indexes);
    }
  }
  return indexes;
}

const validProject = (): LocalProject => ({
  id: "project-1", name: "Projeto para backup", fileName: "original.mp4",
  file: new Blob(["original-video"], { type: "video/mp4" }), duration: 60, goal: "Vídeo de teste",
  segments: [{ start: 1, end: 3, text: "Uma fala" }],
  clips: [{ id: "clip-1", title: "Momento marcante", hook: "Preste atenção", start: 5, end: 25, score: 90, reason: "Trecho completo", hashtags: ["#corte", "#video", "#dica"], cameraAngles: [{ id: "camera-b", name: "Câmera B", file: new Blob(["camera-video"], { type: "video/webm" }), syncOffset: -1.5 }], brollOverlays: [{ id: "broll-1", name: "Detalhe", file: new Blob(["broll-video"], { type: "video/mp4" }), start: 8, end: 14, sourceOffset: 1, layout: "pip", scale: 35, transitionIn: 0.3, transitionOut: 0.3 }], audioSettings: { includeOriginal: true, originalVolume: 100, originalFadeIn: 0, originalFadeOut: 0, backgroundMusic: new Blob(["music"], { type: "audio/mpeg" }), backgroundMusicName: "trilha.mp3", backgroundMusicOffset: 17.5, backgroundVolume: 20, backgroundFadeIn: 0, backgroundFadeOut: 0, narration: new Blob(["voice"], { type: "audio/wav" }), narrationName: "voz.wav", narrationSourceOffset: 6.25, narrationDuration: 18.5, narrationVolume: 100, narrationOffset: 0, narrationFadeIn: 0, narrationFadeOut: 0, duckMusicDuringNarration: false } }],
  activeId: "clip-1", updatedAt: 1_800_000_000_000,
});
describe("portable local project backups", () => {
  it("round-trips metadata, original video, cameras, B-roll, music and narration", async () => {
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
    const restoredClip = restored.clips[0]!;
    expect(await readBlobText(restoredClip.brollOverlays![0]!.file)).toBe("broll-video");
    expect(await readBlobText(restoredClip.audioSettings!.backgroundMusic!)).toBe("music");
    expect(await readBlobText(restoredClip.audioSettings!.narration!)).toBe("voice");
    expect(restoredClip.audioSettings?.duckMusicDuringNarration).toBe(false);
    expect(restoredClip.audioSettings?.narrationDuration).toBe(18.5);
    expect(restoredClip.audioSettings?.backgroundMusicOffset).toBe(17.5);
    expect(restoredClip.audioSettings?.narrationSourceOffset).toBe(6.25);
  });
  it("supports YouTube-only projects without embedded media", async () => {
    const youtube: LocalProject = { id: "youtube-1", name: "YouTube", fileName: "YouTube · abc123DEF_-", sourceType: "youtube", sourceUrl: "https://www.youtube.com/watch?v=abc123DEF_-", duration: 0, goal: "", segments: [], clips: [], activeId: null, updatedAt: 1_800_000_000_000 };
    const restored = await importLocalProjectBackup(exportLocalProjectBackup(youtube));
    expect(restored.sourceUrl).toBe(youtube.sourceUrl);
    expect(restored.file).toBeUndefined();
  });
  it("rejects duplicate media references in the archive index", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      const indexes = collectBlobReferenceIndexes(header.project);
      expect(indexes.length).toBeGreaterThan(1);
      const first = indexes[0]!;
      const second = indexes[1]!;
      const replaceFirstReference = (value: unknown): boolean => {
        if (Array.isArray(value)) {
          for (const item of value) if (replaceFirstReference(item)) return true;
        } else if (value !== null && typeof value === "object") {
          const record = value as Record<string, unknown>;
          if (record["__cortaAiBlobRef"] === first) {
            record["__cortaAiBlobRef"] = second;
            return true;
          }
          for (const child of Object.values(record)) if (replaceFirstReference(child)) return true;
        }
        return false;
      };
      expect(replaceFirstReference(header.project)).toBe(true);
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("referências duplicadas");
  });

  it("rejects media references outside the archive index", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      const indexes = collectBlobReferenceIndexes(header.project);
      expect(indexes.length).toBeGreaterThan(0);
      const invalidIndex = header.blobs.length;
      const replaceFirstReference = (value: unknown): boolean => {
        if (Array.isArray(value)) {
          for (const item of value) if (replaceFirstReference(item)) return true;
        } else if (value !== null && typeof value === "object") {
          const record = value as Record<string, unknown>;
          if (Object.prototype.hasOwnProperty.call(record, "__cortaAiBlobRef")) {
            record["__cortaAiBlobRef"] = invalidIndex;
            return true;
          }
          for (const child of Object.values(record)) if (replaceFirstReference(child)) return true;
        }
        return false;
      };
      expect(replaceFirstReference(header.project)).toBe(true);
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("Referência de mídia inválida");
  });

  it("rejects prototype-sensitive property names in imported project data", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      Object.defineProperty(header.project as object, "__proto__", {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
      });
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("propriedade não permitida");
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it("rejects excessively deep nested project data before validating the snapshot", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      let nested: unknown = "goal";
      for (let index = 0; index < 105; index += 1) nested = [nested];
      (header.project as Record<string, unknown>)["goal"] = nested;
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("Estrutura do backup muito profunda");
  });

  it("rejects archive media entries that are not referenced by the project", async () => {
    const archive = await addOrphanMediaEntry(exportLocalProjectBackup(validProject()));
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("não referenciados");
  });
  it("rejects unknown formats, invalid snapshots and truncated media", async () => {
    await expect(importLocalProjectBackup(new Blob(["not a backup"]))).rejects.toThrow("não é um backup");
    expect(() => exportLocalProjectBackup({ ...validProject(), name: "" })).toThrow("Identificação do projeto inválida");
    const archive = exportLocalProjectBackup(validProject());
    await expect(importLocalProjectBackup(archive.slice(0, archive.size - 1))).rejects.toThrow("não corresponde");
  });


  it("rejects blob reference markers that contain extra properties", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      const addUnexpectedProperty = (value: unknown): boolean => {
        if (Array.isArray(value)) {
          for (const item of value) if (addUnexpectedProperty(item)) return true;
        } else if (value !== null && typeof value === "object") {
          const record = value as Record<string, unknown>;
          if (Object.prototype.hasOwnProperty.call(record, "__cortaAiBlobRef")) {
            record["unexpected"] = "must not be ignored";
            return true;
          }
          for (const child of Object.values(record)) if (addUnexpectedProperty(child)) return true;
        }
        return false;
      };
      expect(addUnexpectedProperty(header.project)).toBe(true);
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("Referência de mídia inválida");
  });

  it.each([
    { size: 0, type: "video/mp4" },
    { size: -1, type: "video/mp4" },
    { size: 1.5, type: "video/mp4" },
    { size: Number.MAX_SAFE_INTEGER + 1, type: "video/mp4" },
    { size: 1, type: "x".repeat(256) },
  ])("rejects malformed media descriptors: %o", async (descriptor) => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      header.blobs[0] = descriptor;
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("Lista de arquivos do backup inválida");
  });

  it("rejects an archive index with more media entries than the supported limit", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      header.blobs = Array.from({ length: 129 }, () => ({ size: 1, type: "application/octet-stream" }));
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("Formato ou versão do backup não reconhecidos");
  });

  it("rejects oversized aggregate media declarations before reading payload bytes", async () => {
    const archive = await rewriteBackupHeader(exportLocalProjectBackup(validProject()), (header) => {
      header.blobs = [
        { size: 900 * 1024 * 1024, type: "video/mp4" },
        { size: 900 * 1024 * 1024, type: "video/mp4" },
      ];
    });
    await expect(importLocalProjectBackup(archive)).rejects.toThrow("ultrapassa o limite de 1,7 GB");
  });

});
