import type { Clip, ClipOrientation, TimedWord } from "./clips";
import { buildCaptionCues, DEFAULT_CAPTION_STYLE, DEFAULT_CLIP_AUDIO_SETTINGS, DEFAULT_CLIP_ORIENTATION } from "./clips";
import { exportClip, createExportFileName } from "./export-clip";
import { ensureMp4Export } from "./ensure-mp4-export";
import { renderClipsSequentially, type BatchRenderProgress, type BatchRenderItemResult } from "./render-clips-batch";
import { saveRenderedClip, type RenderedClipAsset } from "./rendered-clip-storage";

export type ProjectBatchExportOutput = { blob: Blob; ext: string; title: string };

export type ProjectBatchExportOptions = {
  projectId: string;
  src: string;
  sourceFile: Blob;
  clips: Clip[];
  words: TimedWord[];
  resolution: 720 | 1080;
  orientation?: ClipOrientation;
  signal?: AbortSignal;
  onProgress?: (progress: BatchRenderProgress) => void;
  onItemResult?: (result: BatchRenderItemResult<ProjectBatchExportOutput>) => void;
  onWarning?: (message: string) => void;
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
  const orientation = options.orientation ?? DEFAULT_CLIP_ORIENTATION;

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
        end: clip.end, cleanup: clip.cleanup,
        cropX: clip.cropX ?? 50,
        cropKeyframes: clip.cropKeyframes,
        framingMode: clip.framingMode,
        orientation,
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
        normalizeVolume: audio.normalizeVolume ?? false, censorProfanity: audio.censorProfanity ?? false, censorMode: audio.censorMode, censorExcluded: audio.censorExcluded,
        onWarning: options.onWarning,
        cameraAngles: clip.cameraAngles,
        cameraSwitches: clip.cameraSwitches,
        brollOverlays: clip.brollOverlays,
        captionStyle: clip.captionStyle ?? DEFAULT_CAPTION_STYLE,
        resolution: options.resolution,
        signal,
        onProgress: (progress) => onProgress(progress * 90),
      });
      const mp4 = await ensureMp4Export(blob, {
        signal,
        onProgress: (progress) => onProgress(90 + progress * 10),
      });
      return { blob: mp4, ext: "mp4", title: clip.title } satisfies ProjectBatchExportOutput;
    },
    persist: async (output: ProjectBatchExportOutput) => {
      const mimeType = output.blob.type.split(";")[0]?.trim().toLowerCase();
      if (mimeType !== "video/mp4" || output.ext !== "mp4") {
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
    },
  }));

  return renderClipsSequentially(items, {
    ...(options.signal ? { signal: options.signal } : {}),
    ...(options.onProgress ? { onProgress: options.onProgress } : {}),
    ...(options.onItemResult ? { onItemResult: options.onItemResult } : {}),
  });
}
