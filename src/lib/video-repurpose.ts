import { z } from "zod"; import { assertGeminiNotBlocked, GeminiJsonError, parseGeminiJson, withGeminiJsonRetry } from "./gemini-json";
import { COVER_ACCENTS, wrapCoverText } from "./clip-cover";

/**
 * Passo 37 — reaproveitar o vídeo inteiro (Premium, sem bloquear o uso).
 * Capítulos no formato do YouTube, resumo em texto e carrossel de frases
 * fortes, gerados a partir de um projeto já processado. Com a chave Gemini
 * do usuário a chamada sai direto do navegador (padrão do Passo 25); sem
 * chave, uma versão local honesta é montada dos cortes/títulos/ganchos.
 */

export type RepurposeChapter = { start: number; title: string };
export type RepurposeQuote = { text: string; start?: number | undefined };
export type RepurposeSourceKind = "gemini" | "local";

export type VideoRepurpose = {
  chapters: RepurposeChapter[];
  summary: string;
  keyPoints: string[];
  quotes: RepurposeQuote[];
  source: RepurposeSourceKind;
  generatedAt: string;
};

export type RepurposeClipInput = {
  title: string;
  hook?: string | undefined;
  reason?: string | undefined;
  start: number;
  end: number;
  score?: number | undefined;
};

export type RepurposeSegmentInput = { start: number; end: number; text: string };

export type RepurposeInput = {
  fileName?: string | undefined;
  duration?: number | undefined;
  clips: RepurposeClipInput[];
  segments: RepurposeSegmentInput[];
};

export const CAROUSEL_WIDTH = 1080;
export const CAROUSEL_HEIGHT = 1350;
export const MAX_CHAPTERS = 20;
export const MAX_QUOTES = 8;
export const MIN_CHAPTER_GAP_SECONDS = 10;

const clean = (value: unknown, max = 300): string =>
  typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";

/** Tempo no formato aceito pelo YouTube: MM:SS ou H:MM:SS. */
export function formatChapterTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function parseChapterTime(value: string): number | null {
  const match = value.trim().match(/^(?:(\d+):)?([0-5]?\d):([0-5]\d)$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  return hours * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/**
 * Normaliza capítulos: ordena por tempo, força o primeiro em 00:00, remove
 * duplicados/fora da duração e garante tempos estritamente crescentes com
 * respiro mínimo entre capítulos.
 */
export function normalizeChapters(
  chapters: RepurposeChapter[],
  duration?: number,
): RepurposeChapter[] {
  const maxStart =
    duration && Number.isFinite(duration) && duration > 0 ? Math.floor(duration) : Infinity;
  const sorted = chapters
    .map((chapter) => ({
      start: Math.max(0, Math.floor(chapter.start)),
      title: clean(chapter.title, 90),
    }))
    .filter((chapter) => chapter.title.length > 0 && chapter.start <= maxStart)
    .sort((a, b) => a.start - b.start);
  const result: RepurposeChapter[] = [];
  for (const chapter of sorted) {
    if (result.length >= MAX_CHAPTERS) break;
    const previous = result[result.length - 1];
    if (previous && chapter.start - previous.start < MIN_CHAPTER_GAP_SECONDS) continue;
    if (previous && previous.title.toLowerCase() === chapter.title.toLowerCase()) continue;
    result.push(chapter);
  }
  if (result.length === 0) return [{ start: 0, title: "Introdução" }];
  const first = result[0]; if (first) result[0] = { start: 0, title: first.title };
  return result.filter(
    (chapter, index) => index === 0 || chapter.start > (result[index - 1]?.start ?? -1),
  );
}

export function chaptersToText(chapters: RepurposeChapter[], duration?: number): string {
  return normalizeChapters(chapters, duration)
    .map((chapter) => `${formatChapterTime(chapter.start)} ${chapter.title}`)
    .join("\n");
}

/** Lê de volta o texto editado pela pessoa (uma linha por capítulo). */
export function parseChaptersText(text: string, duration?: number): RepurposeChapter[] {
  const chapters: RepurposeChapter[] = [];
  for (const line of text.split("\n")) {
    const match = line.trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s*[-–—]?\s+(.+)$/);
    if (!match) continue;
    const start = match[1] ? parseChapterTime(match[1]) : null;
    if (start === null) continue;
    if (match[2]) chapters.push({ start, title: match[2] });
  }
  return normalizeChapters(chapters, duration);
}

export function summaryToText(repurpose: Pick<VideoRepurpose, "summary" | "keyPoints">): string {
  const points = repurpose.keyPoints.map((point) => `- ${point}`).join("\n");
  return points ? `${repurpose.summary}\n\nPontos principais:\n${points}` : repurpose.summary;
}

/** Agrupa palavras com tempos em trechos legíveis para o prompt e o resumo local. */
export function wordsToSegments(
  words: { word: string; start: number; end: number }[],
  maxChars = 220,
): RepurposeSegmentInput[] {
  const segments: RepurposeSegmentInput[] = [];
  let current: RepurposeSegmentInput | null = null;
  for (const word of words) {
    const text = clean(word.word, 60);
    if (!text) continue;
    if (!current) {
      current = { start: word.start, end: word.end, text };
    } else if (current.text.length + text.length + 1 > maxChars) {
      segments.push(current);
      current = { start: word.start, end: word.end, text };
    } else {
      current = { start: current.start, end: word.end, text: `${current.text} ${text}` };
    }
  }
  if (current) segments.push(current);
  return segments;
}

const dedupe = (items: string[]): string[] => {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = item.toLowerCase();
    if (!item || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/**
 * Frases fortes do carrossel: ganchos dos cortes melhor avaliados primeiro,
 * depois títulos, sempre sem repetir e em tamanho que cabe no cartão.
 */
export function selectCarouselQuotes(
  clips: RepurposeClipInput[],
  max = MAX_QUOTES,
): RepurposeQuote[] {
  const ranked = [...clips].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
  const quotes: RepurposeQuote[] = [];
  const seen = new Set<string>();
  const push = (text: string, start: number) => {
    const value = clean(text, 140);
    const key = value.toLowerCase();
    if (value.length < 12 || seen.has(key) || quotes.length >= max) return;
    seen.add(key);
    quotes.push({ text: value, start: Math.max(0, Math.floor(start)) });
  };
  for (const clip of ranked) if (clip.hook) push(clip.hook, clip.start);
  for (const clip of ranked) push(clip.title, clip.start);
  return quotes.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

/** Versão local honesta: só reaproveita títulos, ganchos e motivos existentes. */
export function buildLocalRepurpose(input: RepurposeInput, now = new Date()): VideoRepurpose {
  const clips = [...input.clips]
    .filter((clip) => clean(clip.title))
    .sort((a, b) => a.start - b.start);
  const chapters = normalizeChapters(
    [
      { start: 0, title: "Introdução" },
      ...clips.map((clip) => ({ start: clip.start, title: clip.title })),
    ],
    input.duration,
  );
  const titles = dedupe(clips.map((clip) => clean(clip.title, 120)));
  const summary =
    titles.length > 0
      ? `Neste vídeo, os temas principais são: ${titles.slice(0, 4).join("; ")}. ` +
        "Resumo montado localmente a partir dos cortes já escolhidos — edite à vontade " +
        "ou gere com a sua chave Gemini para um texto mais completo."
      : "Ainda não há cortes neste projeto para montar o resumo local.";
  const keyPoints = dedupe(
    clips.map((clip) => clean(clip.reason || clip.hook || clip.title, 180)),
  ).slice(0, 8);
  return {
    chapters,
    summary,
    keyPoints,
    quotes: selectCarouselQuotes(clips),
    source: "local",
    generatedAt: now.toISOString(),
  };
}

const geminiSchema = z.object({
  chapters: z
    .array(z.object({ start: z.number().min(0), title: z.string().min(1).max(90) }))
    .min(1)
    .max(MAX_CHAPTERS),
  summary: z.string().min(20).max(1600),
  keyPoints: z.array(z.string().min(3).max(220)).min(1).max(10),
  quotes: z
    .array(
      z.object({ text: z.string().min(8).max(160), start: z.number().min(0).optional() }),
    )
    .min(1)
    .max(MAX_QUOTES),
});

/** Valida a resposta da IA; qualquer desvio vira erro em português, sem travar a tela. */
export function parseGeminiRepurpose(
  raw: string,
  input: RepurposeInput,
  now = new Date(),
): VideoRepurpose {
  const start = raw.search(/[{[]/);
  const end = raw.length;
  if (start < 0 || end <= start) {
    throw new GeminiJsonError("A IA respondeu em um formato inesperado. Tente gerar de novo; se continuar, tente com um vídeo menor.");
  }
  let parsed: unknown;
  try {
    parsed = parseGeminiJson(raw.slice(start, end));
  } catch {
    throw new GeminiJsonError("A IA respondeu em um formato inesperado. Tente gerar de novo; se continuar, tente com um vídeo menor.");
  }
  const result = geminiSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error("A IA devolveu capítulos ou textos incompletos. Tente gerar de novo.");
  }
  const data = result.data;
  const quotes: RepurposeQuote[] = [];
  const seen = new Set<string>();
  for (const quote of data.quotes) {
    const text = clean(quote.text, 140);
    if (!text || seen.has(text.toLowerCase())) continue;
    seen.add(text.toLowerCase());
    quotes.push({
      text,
      ...(quote.start !== undefined ? { start: Math.floor(quote.start) } : {}),
    });
  }
  return {
    chapters: normalizeChapters(data.chapters, input.duration),
    summary: clean(data.summary, 1600),
    keyPoints: dedupe(data.keyPoints.map((point) => clean(point, 220))).slice(0, 10),
    quotes: quotes.length > 0 ? quotes : selectCarouselQuotes(input.clips),
    source: "gemini",
    generatedAt: now.toISOString(),
  };
}

export function buildRepurposePrompt(input: RepurposeInput): string {
  const transcript = input.segments
    .slice(0, 240)
    .map((segment) => `[${formatChapterTime(segment.start)}] ${clean(segment.text, 400)}`)
    .join("\n")
    .slice(0, 24000);
  const clips = input.clips
    .map(
      (clip) =>
        `- ${formatChapterTime(clip.start)} ${clean(clip.title, 120)}` +
        (clip.hook ? ` | gancho: ${clean(clip.hook, 160)}` : "") +
        (clip.score !== undefined ? ` | nota: ${clip.score}` : ""),
    )
    .join("\n");
  return [
    "Você reaproveita um vídeo já processado em três entregas, em português do Brasil.",
    "Use SOMENTE a transcrição e os cortes abaixo. Não invente fato, nome, número ou promessa fora deles.",
    "Responda apenas JSON válido, sem markdown, neste formato:",
    '{"chapters":[{"start":0,"title":"Introdução"}],"summary":"...","keyPoints":["..."],"quotes":[{"text":"...","start":0}]}',
    "Regras: primeiro capítulo em start 0; capítulos em ordem crescente de start, de 3 a 12, títulos curtos;",
    "summary curto (até 3 frases) para descrição/blog/newsletter; keyPoints de 3 a 8 tópicos;",
    "quotes de 3 a 8 frases fortes ditas no vídeo (copie o sentido fiel da transcrição), com o start aproximado.",
    input.fileName ? `Arquivo: ${clean(input.fileName, 160)}` : "",
    input.duration ? `Duração em segundos: ${Math.round(input.duration)}` : "",
    `Cortes já escolhidos:\n${clips || "(nenhum)"}`,
    `Transcrição com tempos:\n${transcript || "(sem transcrição; use só os cortes)"}`,
  ]
    .filter(Boolean)
    .join("\n");
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";

/**
 * Gera as entregas. Com chave do usuário, chama o Gemini direto do navegador;
 * sem chave, devolve a versão local. Erros vêm em português.
 */
export async function generateVideoRepurpose(
  input: RepurposeInput,
  options: { apiKey?: string | undefined; fetchImpl?: typeof fetch | undefined } = {},
): Promise<{ repurpose: VideoRepurpose; notice: string }> {
  const apiKey = options.apiKey?.trim();
  if (!apiKey) {
    return {
      repurpose: buildLocalRepurpose(input),
      notice:
        "Gerado localmente a partir dos cortes, títulos e ganchos existentes. " +
        "Adicione sua chave Gemini nas configurações para uma versão mais completa.",
    };
  }
  const fetchImpl = options.fetchImpl ?? fetch; return withGeminiJsonRetry(async (_attemptIndex, signal) => {
  let response: Response;
  try {
    response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST", signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildRepurposePrompt(input) }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      },
    );
  } catch {
    throw new Error("Não consegui falar com o Gemini. Confira sua conexão e tente de novo.");
  }
  if (!response.ok) {
    throw new Error(
      response.status === 400 || response.status === 403
        ? "Sua chave Gemini foi recusada. Confira a chave nas configurações."
        : "O Gemini não respondeu agora. Tente de novo em alguns instantes.",
    );
  }
  const payload = (await response.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  } | null; assertGeminiNotBlocked(payload);
  const text =
    payload?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  return {
    repurpose: parseGeminiRepurpose(text, input),
    notice: "Gerado com a sua chave Gemini, direto do seu navegador.", }; }, { timeoutMs: 90_000, label: "o reaproveitamento" });
}

// --- Persistência junto do projeto local (mesmo navegador, sem rede) ---

export const REPURPOSE_STORAGE_PREFIX = "corta-ai:video-repurpose:";

export function repurposeStorageKey(projectKey: string): string {
  return `${REPURPOSE_STORAGE_PREFIX}${projectKey}`;
}

const storedSchema = z.object({
  chapters: z.array(z.object({ start: z.number().min(0), title: z.string().min(1) })),
  summary: z.string(),
  keyPoints: z.array(z.string()),
  quotes: z.array(
    z.object({ text: z.string().min(1), start: z.number().min(0).optional() }),
  ),
  source: z.enum(["gemini", "local"]),
  generatedAt: z.string(),
});

export function serializeRepurpose(repurpose: VideoRepurpose): string {
  return JSON.stringify(repurpose);
}

export function deserializeRepurpose(raw: string | null): VideoRepurpose | null {
  if (!raw) return null;
  try {
    const result = storedSchema.safeParse(JSON.parse(raw));
    if (!result.success) return null;
    return { ...result.data, chapters: normalizeChapters(result.data.chapters) };
  } catch {
    return null;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

const defaultStorage = (): StorageLike | null => {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
};

export function loadStoredRepurpose(
  projectKey: string,
  storage: StorageLike | null = defaultStorage(),
): VideoRepurpose | null {
  if (!storage || !projectKey) return null;
  try {
    return deserializeRepurpose(storage.getItem(repurposeStorageKey(projectKey)));
  } catch {
    return null;
  }
}

export function saveStoredRepurpose(
  projectKey: string,
  repurpose: VideoRepurpose,
  storage: StorageLike | null = defaultStorage(),
): boolean {
  if (!storage || !projectKey) return false;
  try {
    storage.setItem(repurposeStorageKey(projectKey), serializeRepurpose(repurpose));
    return true;
  } catch {
    return false;
  }
}

// --- Carrossel 1080×1350 (4:5), no visual da capa do Passo 32 ---

export type CarouselGeometry = {
  width: number;
  height: number;
  padding: number;
  contentWidth: number;
  fontSize: number;
  lineHeight: number;
  maxLines: number;
};

/** Geometria pura do cartão: fonte menor para frases mais longas. */
export function carouselGeometry(quoteLength: number): CarouselGeometry {
  const padding = 96;
  const fontSize = quoteLength <= 60 ? 76 : quoteLength <= 100 ? 64 : 54;
  return {
    width: CAROUSEL_WIDTH,
    height: CAROUSEL_HEIGHT,
    padding,
    contentWidth: CAROUSEL_WIDTH - padding * 2,
    fontSize,
    lineHeight: Math.round(fontSize * 1.25),
    maxLines: 7,
  };
}

export function carouselFileName(index: number): string {
  return `carrossel-frase-${String(index + 1).padStart(2, "0")}.png`;
}

type CanvasContextLike = Pick<
  CanvasRenderingContext2D,
  | "fillRect"
  | "fillText"
  | "measureText"
  | "createLinearGradient"
  | "beginPath"
  | "arc"
  | "fill"
  | "save"
  | "restore"
> & { fillStyle: string | CanvasGradient | CanvasPattern; font: string; textAlign: string; textBaseline: string };

/** Desenha um cartão do carrossel reaproveitando acentos e quebra da capa. */
export function drawCarouselCard(
  ctx: CanvasContextLike,
  quote: RepurposeQuote,
  index: number,
  total: number,
): void {
  const geometry = carouselGeometry(quote.text.length);
  const accent = COVER_ACCENTS[index % COVER_ACCENTS.length] ?? { from: "#7C3AED", to: "#22D3EE" };
  ctx.fillStyle = "#0A0822";
  ctx.fillRect(0, 0, geometry.width, geometry.height);
  const gradient = ctx.createLinearGradient(0, 0, geometry.width, geometry.height);
  gradient.addColorStop(0, "#7C3AED");
  gradient.addColorStop(1, "#22D3EE");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, geometry.width, 18);
  ctx.fillRect(0, geometry.height - 18, geometry.width, 18);
  ctx.save();
  ctx.fillStyle = accent.from;
  ctx.beginPath();
  ctx.arc(geometry.width - 140, 220, 260, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillStyle = accent.to;
  ctx.font = "700 34px Inter, system-ui, sans-serif";
  ctx.fillText(`FRASE ${index + 1} DE ${total}`, geometry.padding, 110);
  ctx.font = `800 ${geometry.fontSize}px Inter, system-ui, sans-serif`;
  const lines = wrapCoverText(
    quote.text, Math.max(12, Math.floor(geometry.contentWidth / (geometry.fontSize * 0.52))), geometry.maxLines,
  ).slice(0, geometry.maxLines);
  const blockHeight = lines.length * geometry.lineHeight;
  let y = Math.max(300, (geometry.height - blockHeight) / 2);
  ctx.fillStyle = "#FFFFFF";
  for (const line of lines) {
    ctx.fillText(line, geometry.padding, y);
    y += geometry.lineHeight;
  }
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.font = "600 32px Inter, system-ui, sans-serif";
  const footer =
    quote.start !== undefined
      ? `Corta Aí · ${formatChapterTime(quote.start)} do vídeo`
      : "Corta Aí";
  ctx.fillText(footer, geometry.padding, geometry.height - 150);
}
