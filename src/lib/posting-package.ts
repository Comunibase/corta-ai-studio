import { comRodizioGemini, GeminiFreeModelsExhaustedError } from "./gemini-models";
// Passo 31 — pacote de postagem (Premium): textos prontos para TikTok,
// Instagram Reels e YouTube Shorts a partir do que o corte já tem
// (título, gancho, motivo, hashtags e transcrição).
//
// Módulo neutro (sem server functions), no padrão do Passo 25: com a
// chave Gemini do usuário, a geração sai direto do navegador; sem chave
// (ou se a IA falhar), monta um pacote local honesto a partir do título,
// do gancho e das hashtags do corte, sem fingir que foi IA. Nada aqui
// inventa fato que não esteja no corte: o pacote local só reaproveita os
// textos do corte e o prompt manda a IA fazer o mesmo.
import { z } from "zod";
import {
  assertGeminiNotBlocked,
  GeminiJsonError,
  parseGeminiJson,
  withGeminiJsonRetry,
} from "./gemini-json";

export type PostingPlatform = "tiktok" | "reels" | "shorts";

export type PostingPackageEntry = {
  title: string;
  description: string;
  hashtags: string[];
  pinnedComment: string;
};

export type PostingPackage = Record<PostingPlatform, PostingPackageEntry>;

export type PostingPackageSource = {
  title: string;
  hook: string;
  reason?: string | undefined;
  hashtags: string[];
  transcript: string;
};

export type PostingPackageResult = {
  package: PostingPackage;
  source: "gemini" | "local";
  notice?: string;
};

export type PostingPlatformSpec = {
  id: PostingPlatform;
  label: string;
  titleLabel: string;
  titleLimit: number;
  descriptionLimit: number;
  hashtagLimit: number;
  pinnedCommentLimit: number;
};

// Limites conservadores de cada plataforma: legenda do TikTok e do
// Instagram até 2.200 caracteres; título do YouTube até 100 e descrição
// até 5.000. Quantidade de hashtags no estilo de cada uma: poucas e
// diretas no TikTok, mais no Reels e bem poucas no Shorts (acima de 15
// o YouTube ignora todas).
export const POSTING_PLATFORMS: PostingPlatformSpec[] = [
  {
    id: "tiktok",
    label: "TikTok",
    titleLabel: "Legenda",
    titleLimit: 2200,
    descriptionLimit: 2200,
    hashtagLimit: 8,
    pinnedCommentLimit: 150,
  },
  {
    id: "reels",
    label: "Instagram Reels",
    titleLabel: "Legenda",
    titleLimit: 2200,
    descriptionLimit: 2200,
    hashtagLimit: 15,
    pinnedCommentLimit: 500,
  },
  {
    id: "shorts",
    label: "YouTube Shorts",
    titleLabel: "Título",
    titleLimit: 100,
    descriptionLimit: 5000,
    hashtagLimit: 5,
    pinnedCommentLimit: 500,
  },
];

export const POSTING_PLATFORM_SPECS: Record<PostingPlatform, PostingPlatformSpec> =
  Object.fromEntries(POSTING_PLATFORMS.map((spec) => [spec.id, spec])) as Record<
    PostingPlatform,
    PostingPlatformSpec
  >;

export const POSTING_PACKAGE_LOCAL_NOTICE =
  "Pacote montado localmente a partir do título, do gancho e das hashtags do corte. Com a sua chave Gemini nas Configurações, o texto fica mais trabalhado para cada plataforma.";

const PINNED_COMMENT_LOCAL = "Qual parte mais chamou a sua atenção? Comenta aqui.";

function cleanText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Corta respeitando o limite, sem partir a última palavra quando dá. */
export function truncateToLimit(value: string, limit: number): string {
  const text = cleanText(value);
  if (limit <= 0) return "";
  if (text.length <= limit) return text;
  const cut = text.slice(0, limit);
  const lastSpace = cut.lastIndexOf(" ");
  const base = lastSpace > limit * 0.6 ? cut.slice(0, lastSpace) : cut;
  return base.trim();
}

/** Normaliza hashtags: tira espaços/pontuação, põe "#", deduplica e limita. */
export function normalizeHashtags(raw: string[] | string, limit: number): string[] {
  const tokens = Array.isArray(raw) ? raw : raw.split(/[\s,]+/);
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const token of tokens) {
    const word = token
      .replace(/^#+/, "")
      .replace(/[^\p{L}\p{N}_]/gu, "")
      .trim();
    if (!word) continue;
    const tag = `#${word}`;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tags.push(tag);
    if (tags.length >= limit) break;
  }
  return tags;
}

/** Aplica os limites da plataforma a uma entrada qualquer (IA ou edição). */
export function normalizePostingEntry(
  platform: PostingPlatform,
  entry: PostingPackageEntry,
): PostingPackageEntry {
  const spec = POSTING_PLATFORM_SPECS[platform];
  let hashtags = normalizeHashtags(entry.hashtags, spec.hashtagLimit);
  if (platform === "shorts" && spec.hashtagLimit > 0) {
    const hasShorts = hashtags.some((tag) => tag.toLowerCase() === "#shorts");
    if (!hasShorts) {
      hashtags = [...hashtags.slice(0, spec.hashtagLimit - 1), "#Shorts"];
    }
  }
  return {
    title: truncateToLimit(entry.title, spec.titleLimit),
    description: truncateToLimit(entry.description, spec.descriptionLimit),
    hashtags,
    pinnedComment: truncateToLimit(entry.pinnedComment, spec.pinnedCommentLimit),
  };
}

export function normalizePostingPackage(pkg: PostingPackage): PostingPackage {
  return {
    tiktok: normalizePostingEntry("tiktok", pkg.tiktok),
    reels: normalizePostingEntry("reels", pkg.reels),
    shorts: normalizePostingEntry("shorts", pkg.shorts),
  };
}

function joinDistinct(parts: string[]): string {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const part of parts) {
    const text = cleanText(part);
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(text);
  }
  return kept.join(" ");
}

/**
 * Pacote local de reserva: só reaproveita título, gancho, motivo,
 * hashtags e um trecho da transcrição do corte. Não inventa fato novo.
 */
export function buildLocalPostingPackage(source: PostingPackageSource): PostingPackage {
  const title = cleanText(source.title) || cleanText(source.hook) || "Corte do vídeo";
  const hook = cleanText(source.hook);
  const reason = cleanText(source.reason ?? "");
  const excerpt = truncateToLimit(source.transcript, 240);
  const descriptionBase = joinDistinct([hook, reason]) || excerpt;
  const tiktokDescription = joinDistinct([hook ? title : "", reason]) || excerpt;
  return normalizePostingPackage({
    tiktok: {
      title: hook || title,
      description: tiktokDescription,
      hashtags: source.hashtags,
      pinnedComment: PINNED_COMMENT_LOCAL,
    },
    reels: {
      title,
      description: descriptionBase,
      hashtags: source.hashtags,
      pinnedComment: PINNED_COMMENT_LOCAL,
    },
    shorts: {
      title,
      description: descriptionBase,
      hashtags: source.hashtags,
      pinnedComment: PINNED_COMMENT_LOCAL,
    },
  });
}

/** Texto do "Copiar tudo": título/legenda, descrição, hashtags e fixado. */
export function formatPostingEntryForCopy(entry: PostingPackageEntry): string {
  const parts = [entry.title.trim(), entry.description.trim(), entry.hashtags.join(" ")];
  const pinned = entry.pinnedComment.trim();
  if (pinned) parts.push(`Comentário fixado: ${pinned}`);
  return parts.filter(Boolean).join("\n\n");
}

// ---------------------------------------------------------------------------
// Geração com a chave Gemini do usuário (direto do navegador, Passo 25)
// ---------------------------------------------------------------------------

export class PostingPackageProviderError extends Error {
  status: number | null;
  constructor(status: number | null) {
    super("Falha ao gerar o pacote de postagem com o Gemini.");
    this.name = "PostingPackageProviderError";
    this.status = status;
  }
}

export function describePostingPackageError(status: number | null): string {
  if (status === 400 || status === 401 || status === 403) {
    return "O Gemini recusou a sua chave. Confira a chave nas Configurações e tente de novo.";
  }
  if (status === 429) {
    return "Você atingiu o limite de uso da sua chave Gemini por agora. Espere um pouco e tente de novo.";
  }
  if (status !== null && status >= 500) {
    return "O Gemini está indisponível no momento. Tente de novo em alguns instantes.";
  }
  return "Não foi possível gerar o pacote com a sua chave Gemini agora. Verifique a conexão e tente de novo.";
}

export function buildPostingPackagePrompt(source: PostingPackageSource): string {
  const specs = POSTING_PLATFORMS.map(
    (spec) =>
      `- ${spec.label}: ${spec.titleLabel.toLowerCase()} com no máximo ${spec.titleLimit} caracteres, descrição curta com no máximo ${spec.descriptionLimit} caracteres, até ${spec.hashtagLimit} hashtags e comentário fixado com no máximo ${spec.pinnedCommentLimit} caracteres.`,
  ).join("\n");
  return [
    "Você prepara textos de postagem em português para um corte de vídeo curto.",
    "Use SOMENTE o que está no título, no gancho, no motivo, nas hashtags e na transcrição abaixo. Não invente fato, nome, número ou promessa que não esteja no corte.",
    "Para cada plataforma, escreva no formato dela:",
    specs,
    "No TikTok, a legenda é direta e começa pelo gancho. No Instagram Reels, a legenda pode ser um pouco mais completa. No YouTube Shorts, o título é curto e chamativo e a descrição resume o corte.",
    "As hashtags devem ser adequadas a cada plataforma em quantidade e estilo, reaproveitando as do corte quando fizer sentido. No Shorts, inclua #Shorts.",
    "O comentário fixado é uma primeira linha curta que convida a comentar, sem inventar fato.",
    'Responda SOMENTE com JSON válido, sem comentários e sem cercas de código, neste formato: {"tiktok":{"title":"","description":"","hashtags":["#exemplo"],"pinnedComment":""},"reels":{"title":"","description":"","hashtags":[],"pinnedComment":""},"shorts":{"title":"","description":"","hashtags":[],"pinnedComment":""}}',
    "",
    `Título do corte: ${cleanText(source.title)}`,
    `Gancho: ${cleanText(source.hook)}`,
    `Motivo da escolha: ${cleanText(source.reason ?? "")}`,
    `Hashtags do corte: ${source.hashtags.join(" ")}`,
    `Transcrição do corte: ${truncateToLimit(source.transcript, 6000)}`,
  ].join("\n");
}

const postingEntrySchema = z.object({
  title: z.string(),
  description: z.string().default(""),
  hashtags: z.array(z.string()).default([]),
  pinnedComment: z.string().default(""),
});

const postingPackageSchema = z.object({
  tiktok: postingEntrySchema,
  reels: postingEntrySchema,
  shorts: postingEntrySchema,
});

/** Parsing/validação da resposta da IA. Devolve null se não for utilizável. */
export function parsePostingPackageResponse(text: string): PostingPackage | null {
  const start = text.search(/[{[]/);
  const end = text.length;
  if (start < 0 || end <= start) return null;
  let parsed: unknown;
  try {
    parsed = parseGeminiJson(text.slice(start, end));
  } catch {
    return null;
  }
  const result = postingPackageSchema.safeParse(parsed);
  if (!result.success) return null;
  const pkg = normalizePostingPackage(result.data);
  if (!pkg.tiktok.title || !pkg.reels.title || !pkg.shorts.title) return null;
  return pkg;
}

function extractGeminiText(payload: unknown): string {
  if (typeof payload !== "object" || payload === null) return "";
  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) return "";
  const content = (candidates[0] as { content?: { parts?: unknown } }).content;
  const parts = content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .map((part) =>
      typeof part === "object" &&
      part !== null &&
      typeof (part as { text?: unknown }).text === "string"
        ? ((part as { text: string }).text as string)
        : "",
    )
    .join("");
}

export async function callGeminiPostingPackage(options: {
  apiKey: string;
  source: PostingPackageSource;
  fetcher?: typeof fetch | undefined;
}): Promise<PostingPackage> {
  const fetcher = options.fetcher ?? fetch;
  return withGeminiJsonRetry(
    async (_attemptIndex, signal) => {
      let response: Response;
      try {
        response = await comRodizioGemini(fetcher, { timeoutMs: 30_000 })(
          "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
          {
            method: "POST",
            signal,
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": options.apiKey,
            },
            body: JSON.stringify({
              contents: [{ parts: [{ text: buildPostingPackagePrompt(options.source) }] }],
              generationConfig: {
                temperature: 0.4,
                responseMimeType: "application/json",
                maxOutputTokens: 4096,
                responseSchema: {
                  type: "OBJECT",
                  properties: {
                    tiktok: {
                      type: "OBJECT",
                      properties: {
                        title: { type: "STRING" },
                        description: { type: "STRING" },
                        hashtags: { type: "ARRAY", items: { type: "STRING" } },
                        pinnedComment: { type: "STRING" },
                      },
                      required: ["title", "description", "hashtags", "pinnedComment"],
                    },
                    reels: {
                      type: "OBJECT",
                      properties: {
                        title: { type: "STRING" },
                        description: { type: "STRING" },
                        hashtags: { type: "ARRAY", items: { type: "STRING" } },
                        pinnedComment: { type: "STRING" },
                      },
                      required: ["title", "description", "hashtags", "pinnedComment"],
                    },
                    shorts: {
                      type: "OBJECT",
                      properties: {
                        title: { type: "STRING" },
                        description: { type: "STRING" },
                        hashtags: { type: "ARRAY", items: { type: "STRING" } },
                        pinnedComment: { type: "STRING" },
                      },
                      required: ["title", "description", "hashtags", "pinnedComment"],
                    },
                  },
                  required: ["tiktok", "reels", "shorts"],
                },
              },
            }),
          },
        );
      } catch (error) {
        throw new PostingPackageProviderError(
          error instanceof GeminiFreeModelsExhaustedError &&
            error.attempts.some((a) => a.reason.includes("429"))
            ? 429
            : null,
        );
      }
      if (!response.ok) throw new PostingPackageProviderError(response.status);
      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new PostingPackageProviderError(null);
      }
      assertGeminiNotBlocked(payload);
      const pkg = parsePostingPackageResponse(extractGeminiText(payload));
      if (!pkg) throw new GeminiJsonError();
      return pkg;
    },
    { timeoutMs: 75_000, label: "o pacote de postagem" },
  );
}

/**
 * Gera o pacote: com chave, tenta o Gemini direto do navegador; sem
 * chave ou em qualquer falha, devolve o pacote local com aviso em
 * português, sem travar o editor.
 */
export async function generatePostingPackage(options: {
  apiKey: string | null;
  source: PostingPackageSource;
  fetcher?: typeof fetch | undefined;
}): Promise<PostingPackageResult> {
  const apiKey = options.apiKey?.trim() ?? "";
  if (!apiKey) {
    return {
      package: buildLocalPostingPackage(options.source),
      source: "local",
      notice: POSTING_PACKAGE_LOCAL_NOTICE,
    };
  }
  try {
    const pkg = await callGeminiPostingPackage({
      apiKey,
      source: options.source,
      fetcher: options.fetcher,
    });
    return { package: pkg, source: "gemini" };
  } catch (error) {
    const status = error instanceof PostingPackageProviderError ? error.status : null;
    return {
      package: buildLocalPostingPackage(options.source),
      source: "local",
      notice: `${describePostingPackageError(status)} Enquanto isso, montamos um pacote local a partir do título, do gancho e das hashtags do corte.`,
    };
  }
}

// ---------------------------------------------------------------------------
// Persistência local junto do corte (sem depender de rede)
// ---------------------------------------------------------------------------

export const POSTING_PACKAGE_STORAGE_PREFIX = "corta-ai:posting-package:";

export type PostingPackageStorage = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

export function postingPackageStorageKey(clipId: string): string {
  return `${POSTING_PACKAGE_STORAGE_PREFIX}${clipId}`;
}

export function serializePostingPackage(
  pkg: PostingPackage,
  savedAt: string = new Date().toISOString(),
): string {
  return JSON.stringify({ version: 1, savedAt, package: normalizePostingPackage(pkg) });
}

export function parseStoredPostingPackage(text: string | null): PostingPackage | null {
  if (!text) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const candidate =
    typeof parsed === "object" && parsed !== null && "package" in parsed
      ? (parsed as { package: unknown }).package
      : parsed;
  const result = postingPackageSchema.safeParse(candidate);
  if (!result.success) return null;
  return normalizePostingPackage(result.data);
}

export function savePostingPackage(
  storage: PostingPackageStorage,
  clipId: string,
  pkg: PostingPackage,
): boolean {
  try {
    storage.setItem(postingPackageStorageKey(clipId), serializePostingPackage(pkg));
    return true;
  } catch {
    return false;
  }
}

export function loadPostingPackage(
  storage: PostingPackageStorage,
  clipId: string,
): PostingPackage | null {
  try {
    return parseStoredPostingPackage(storage.getItem(postingPackageStorageKey(clipId)));
  } catch {
    return null;
  }
}
