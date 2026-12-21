import { z } from "zod";

import { MAX_CLIP_SECONDS, MAX_CLIPS, MIN_CLIP_SECONDS } from "./clips";

const evidenceText = z.string().trim().min(1).max(240);

const rawClipSchema = z.object({
  title: z.string().trim().min(1).max(60),
  hook: z.string().trim().min(1).max(120),
  start: z.number().finite().min(0),
  end: z.number().finite().positive(),
  score: z.number().finite().min(0).max(100),
  reason: z.string().trim().min(1).max(300),
  hashtags: z.array(z.string().trim().min(1).max(40)).min(3).max(5),
  audioEvidence: z.array(
    z.object({
      start: z.number().finite().min(0),
      end: z.number().finite().positive(),
      description: evidenceText,
    }),
  ).min(1).max(5),
  visualEvidence: z.array(
    z.object({
      time: z.number().finite().min(0),
      description: evidenceText,
    }),
  ).min(1).max(5),
});

/**
 * Build a provider-neutral output schema. Evidence timestamps must fall inside
 * their suggested clip and the source duration; callers still normalize clip
 * bounds with normalizeClips before exposing results to the editor.
 */
export function createMultimodalResultSchema(duration: number, limits: { minClipSeconds?: number; maxClipSeconds?: number; maxClips?: number } = {}) {
  if (!Number.isFinite(duration) || duration < MIN_CLIP_SECONDS || duration > 60 * 60) {
    throw new RangeError("Duração inválida para validar a análise multimodal.");
  }

  const minClipSeconds = limits.minClipSeconds ?? MIN_CLIP_SECONDS;
  const maxClipSeconds = limits.maxClipSeconds ?? MAX_CLIP_SECONDS;
  const maxClips = limits.maxClips ?? MAX_CLIPS;
  if (!Number.isInteger(minClipSeconds) || !Number.isInteger(maxClipSeconds) || minClipSeconds < MIN_CLIP_SECONDS || maxClipSeconds > MAX_CLIP_SECONDS || minClipSeconds > maxClipSeconds || !Number.isInteger(maxClips) || maxClips < 1 || maxClips > MAX_CLIPS) {
    throw new RangeError("Limites de seleção de cortes inválidos.");
  }

  return z.object({
    clips: z.array(rawClipSchema).min(1).max(maxClips),
  }).superRefine(({ clips }, ctx) => {
    clips.forEach((clip, index) => {
      if (clip.end <= clip.start || clip.end - clip.start < minClipSeconds || clip.end - clip.start > maxClipSeconds) {
        ctx.addIssue({
          code: "custom",
          path: ["clips", index, "end"],
          message: "A duração do corte não respeita os limites configurados.",
        });
      }
      if (clip.end > duration) {
        ctx.addIssue({
          code: "custom",
          path: ["clips", index, "end"],
          message: "O corte ultrapassa a duração do vídeo.",
        });
      }

      clip.audioEvidence.forEach((evidence, evidenceIndex) => {
        if (evidence.end <= evidence.start || evidence.start < clip.start || evidence.end > clip.end || evidence.end > duration) {
          ctx.addIssue({
            code: "custom",
            path: ["clips", index, "audioEvidence", evidenceIndex],
            message: "A evidência de áudio precisa estar dentro do corte e do vídeo.",
          });
        }
      });

      clip.visualEvidence.forEach((evidence, evidenceIndex) => {
        if (evidence.time < clip.start || evidence.time > clip.end || evidence.time > duration) {
          ctx.addIssue({
            code: "custom",
            path: ["clips", index, "visualEvidence", evidenceIndex, "time"],
            message: "A evidência visual precisa estar dentro do corte e do vídeo.",
          });
        }
      });
    });
  });
}

export type MultimodalResult = z.infer<ReturnType<typeof createMultimodalResultSchema>>;
