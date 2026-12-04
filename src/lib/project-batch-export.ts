import type { Clip, TimedWord } from "./clips";
import { buildCaptionCues, DEFAULT_CAPTION_STYLE, DEFAULT_CLIP_AUDIO_SETTINGS } from "./clips";
import { exportClip, createExportFileName } from "./export-clip";
import { renderClipsSequentially, type BatchRenderProgress, type BatchRenderItemResult } from "./render-clips-batch";
import { saveRenderedClip, type RenderedClipAsset } from "./rendered-clip-storage";

export type ProjectBatchExportOptions = {
  projectId: string;
  src: string;
  sourceFile: Blob;
  clips: Clip[];
  words: TimedWord[];
  resolution: 720 | 1080;
  signal?: AbortSignal;
  onProgress?: (progress: BatchRenderProgress) => void;
  onItemResult?: (result: BatchRenderItemResult<RenderedClipAsset>) => void;
};

/** Render every selected clip with its own saved editing configuration and persist each Blob locally. */
export async function exportProjectClipsBatch(options: ProjectBatchExportOptions) {
  if (!options.projectId.trim()) throw new TypeError("Projeto inválido para exportação.");
  if (!(options.sourceFile instanceof Blob) || options.sourceFile.size <= 0) {
    throw new Error("O arquivo de vídeo original não está disponível para exportação em lote.");
  }
  if (!Array.isArray(options.clips) || options.clips.length === 0) {
    throw new Error("Este projeto não contém cortes para exportar.");
  }

  const items = options.clips.map((clip) => ({
    id: clip.id,
    render: async ({ signal, onProgress }: { signal: AbortSignal; onProgress: (progress: number) => void }) => {
      const audio = { ...DEFAULT_CLIP_AUDIO_SETTINGS, ...(clip.audioSettings ?? {}) };
      const timedWords = clip.wordTimings ?? options.words.filter(
        (word) => word.end > clip.start && word.start < clip.end,
      ).map((word) => ({
        ...word,
        start: Math.max(clip.start, word.start),
        end: Math.min(clip.end, word.end),
      }));
      const captionCues = clip.captions ?? buildCaptionCues(timedWords);
      const { blob, ext } = await exportClip({
        src: options.src,
        sourceBlob: options.sourceFile,
        start: clip.start,
        end: clip.end,
        cropX: clip.cropX ?? 50,
        cropKeyframes: clip.cropKeyframes,
        captionCues,
        timedWords,
        captions: true,
        includeAudio: audio.includeOriginal,
        originalVolume: audio.originalVolume,
        originalFadeIn: audio.originalFadeIn,
        originalFadeOut: audio.originalFadeOut,
        backgroundMusic: audio.backgroundMusic,
        backgroundMusicOffset: audio.backgroundMusicOffset,
        backgroundVolume: audio.backgroundVolume,
        backgroundFadeIn: audio.backgroundFadeIn,
        backgroundFadeOut: audio.backgroundFadeOut,
        narration: audio.narration,
        narrationSourceOffset: audio.narrationSourceOffset,
        narrationVolume: audio.narrationVolume,
        narrationStartOffset: audio.narrationOffset,
        narrationFadeIn: audio.narrationFadeIn,
        narrationFadeOut: audio.narrationFadeOut,
        duckMusicDuringNarration: audio.duckMusicDuringNarration,
        cameraAngles: clip.cameraAngles,
        cameraSwitches: clip.cameraSwitches,
        brollOverlays: clip.brollOverlays,
        captionStyle: clip.captionStyle ?? DEFAULT_CAPTION_STYLE,
        resolution: options.resolution,
        signal,
        onProgress,
      });
      return { blob, ext, title: clip.title };
    },
    persist: async (output: { blob: Blob; ext: string; title: string }) => {
      const mimeType = output.blob.type.split(";")[0]?.trim().toLowerCase();
      if ((mimeType !== "video/mp4" && mimeType !== "video/webm") ||
          (mimeType === "video/mp4" ? "mp4" : "webm") !== output.ext) {
        throw new Error("O formato do arquivo renderizado não corresponde à extensão.");
      }
      const asset: RenderedClipAsset = {
        id: crypto.randomUUID(),
        projectId: options.projectId,
        clipId: clip.id,
        fileName: createExportFileName(output.title, output.ext),
        mimeType,
        extension: output.ext as "mp4" | "webm",
        blob: output.blob,
        size: output.blob.size,
        createdAt: Date.now(),
      };
      await saveRenderedClip(asset);
      return asset;
    },
  }));

  return renderClipsSequentially(items, {
    signal: options.signal,
    onProgress: options.onProgress,
    onItemResult: (result) => {
      if (result.status === "completed" && result.output) {
        options.onItemResult?.({ ...result, output: {
          id: crypto.randomUUID(),
          projectId: options.projectId,
          clipId: result.id,
          fileName: "",
          mimeType: "video/webm",
          extension: "webm",
          blob: new Blob(),
          size: 0,
          createdAt: Date.now(),
        } });
      } else options.onItemResult?.(result as BatchRenderItemResult<RenderedClipAsset>);
    },
  });
}
