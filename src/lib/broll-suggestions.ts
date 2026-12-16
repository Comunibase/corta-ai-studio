import { comRodizioGemini } from "./gemini-models";
import type { TimedWord } from "./clips";
import { describeUserGeminiError } from "./user-gemini-client";
import {
  assertGeminiNotBlocked,
  GeminiJsonError,
  parseGeminiJson,
  withGeminiJsonRetry,
} from "./gemini-json";

/**
 * Passo 30 — B-roll automático pela fala (Premium, sem bloquear uso).
 *
 * A partir da transcrição do corte (palavras com timestamps), sugere momentos
 * em que um B-roll ilustra o que foi dito. Com a chave Gemini do usuário, a
 * análise vai direto do navegador para o Google (mesmo caminho do Passo 25);
 * sem chave — ou se a IA falhar — cai para uma análise local simples por
 * palavras-chave visuais. Nenhuma sugestão nasce sem base na transcrição: a
 * citação precisa existir na fala e o tempo precisa cair dentro do corte.
 */

export const MAX_BROLL_SUGGESTIONS = 5;
export const MIN_BROLL_SUGGESTION_SECONDS = 2;
export const MAX_BROLL_SUGGESTION_SECONDS = 4;
export const DEFAULT_BROLL_SUGGESTION_SECONDS = 3;

export type BrollSuggestionSource = "gemini" | "local";

export interface BrollSuggestion {
  id: string;
  /** Tempo de entrada no vídeo original (segundos), dentro do corte. */
  start: number;
  /** Fim sugerido (segundos); duração curta, ajustável depois no editor. */
  end: number;
  /** Trecho da fala que motivou a sugestão. */
  quote: string;
  termPt: string;
  termEn: string;
  source: BrollSuggestionSource;
  /** Verdadeiro quando o intervalo cruza um B-roll já existente no corte. */
  overlapsExisting: boolean;
}

export interface BrollTimeRange {
  start: number;
  end: number;
}

export interface BrollSuggestionOptions {
  clipStart: number;
  clipEnd: number;
  existing?: BrollTimeRange[];
  max?: number;
}

interface RawSuggestion {
  start?: unknown;
  duration?: unknown;
  quote?: unknown;
  termPt?: unknown;
  termEn?: unknown;
}

/** Palavras visuais comuns (pt → termo de busca em inglês para o banco). */
const VISUAL_KEYWORDS: Record<string, string> = {
  praia: "beach",
  mar: "ocean sea",
  rio: "river",
  montanha: "mountain",
  cidade: "city skyline",
  rua: "street",
  carro: "car driving",
  aviao: "airplane",
  trem: "train",
  bicicleta: "bicycle",
  moto: "motorcycle",
  casa: "house",
  escritorio: "office desk",
  computador: "computer laptop",
  celular: "smartphone",
  dinheiro: "money cash",
  comida: "food",
  cafe: "coffee",
  restaurante: "restaurant",
  academia: "gym workout",
  corrida: "running",
  futebol: "soccer",
  cachorro: "dog",
  gato: "cat",
  crianca: "children playing",
  familia: "family",
  escola: "school classroom",
  hospital: "hospital",
  igreja: "church",
  festa: "party celebration",
  casamento: "wedding",
  viagem: "travel",
  floresta: "forest",
  chuva: "rain",
  neve: "snow",
  sol: "sunset sky",
  lua: "moon night",
  livro: "books reading",
  musica: "music concert",
  trabalho: "people working",
  negocio: "business meeting",
  natureza: "nature landscape",
  campo: "countryside field",
  ponte: "bridge",
  barco: "boat",
  fogueira: "campfire",
  jardim: "garden flowers",
};

function normalizeWord(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function cleanTerm(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 60) : "";
}

function wordsInClip(words: TimedWord[], options: BrollSuggestionOptions): TimedWord[] {
  return words.filter(
    (word) =>
      word.word.trim() &&
      Number.isFinite(word.start) &&
      word.end > options.clipStart &&
      word.start < options.clipEnd,
  );
}

function excerptAround(words: TimedWord[], index: number): string {
  const from = Math.max(0, index - 4);
  const to = Math.min(words.length, index + 5);
  return words
    .slice(from, to)
    .map((word) => word.word.trim())
    .join(" ");
}

function quoteExistsInTranscript(quote: string, words: TimedWord[]): boolean {
  const normalizedQuote = quote.split(/\s+/).map(normalizeWord).filter(Boolean).join(" ");
  if (!normalizedQuote) return false;
  const transcript = words
    .map((word) => normalizeWord(word.word))
    .filter(Boolean)
    .join(" ");
  return transcript.includes(normalizedQuote);
}

export function brollRangesOverlap(a: BrollTimeRange, b: BrollTimeRange): boolean {
  return a.start < b.end && b.start < a.end;
}

/**
 * Valida e normaliza candidatas (da IA ou locais): tempo dentro do corte,
 * duração curta, citação presente na fala, sem sobrepor outra sugestão e no
 * máximo `max` por corte. Cruzar B-roll existente não descarta: marca
 * `overlapsExisting` para a interface avisar antes de aceitar.
 */
export function finalizeBrollSuggestions(
  raw: RawSuggestion[],
  words: TimedWord[],
  options: BrollSuggestionOptions,
  source: BrollSuggestionSource,
): BrollSuggestion[] {
  const inClip = wordsInClip(words, options);
  const max = Math.max(0, Math.min(options.max ?? MAX_BROLL_SUGGESTIONS, MAX_BROLL_SUGGESTIONS));
  const existing = options.existing ?? [];
  const accepted: BrollSuggestion[] = [];

  const candidates = raw
    .filter((item) => item && typeof item === "object")
    .sort((a, b) => Number(a.start) - Number(b.start));

  for (const item of candidates) {
    if (accepted.length >= max) break;
    const startRaw = Number(item.start);
    const termPt = cleanTerm(item.termPt);
    const termEn = cleanTerm(item.termEn);
    if (!Number.isFinite(startRaw) || (!termPt && !termEn)) continue;
    if (startRaw < options.clipStart - 0.5 || startRaw > options.clipEnd) continue;

    const durationRaw = Number(item.duration);
    const duration = Number.isFinite(durationRaw)
      ? Math.min(MAX_BROLL_SUGGESTION_SECONDS, Math.max(MIN_BROLL_SUGGESTION_SECONDS, durationRaw))
      : DEFAULT_BROLL_SUGGESTION_SECONDS;
    let start = Math.max(options.clipStart, Math.min(startRaw, options.clipEnd - 1));
    let end = Math.min(options.clipEnd, start + duration);
    if (end - start < 1) {
      start = Math.max(options.clipStart, end - MIN_BROLL_SUGGESTION_SECONDS);
      end = Math.min(options.clipEnd, start + duration);
      if (end - start < 1) continue;
    }
    start = Math.round(start * 10) / 10;
    end = Math.round(end * 10) / 10;

    const quoteRaw = typeof item.quote === "string" ? item.quote.trim().slice(0, 160) : "";
    let quote = quoteRaw && quoteExistsInTranscript(quoteRaw, inClip) ? quoteRaw : "";
    if (!quote) {
      const nearest = inClip.findIndex((word) => word.end > start);
      if (nearest < 0) continue;
      quote = excerptAround(inClip, nearest);
    }

    const range = { start, end };
    if (accepted.some((suggestion) => brollRangesOverlap(suggestion, range))) continue;
    accepted.push({
      id: `${source}-${start}-${normalizeWord(termEn || termPt)}`,
      start,
      end,
      quote,
      termPt: termPt || termEn,
      termEn: termEn || termPt,
      source,
      overlapsExisting: existing.some((itemRange) => brollRangesOverlap(itemRange, range)),
    });
  }
  return accepted;
}

/** Análise local por palavras-chave visuais — sem chave e sem rede. */
export function suggestBrollLocally(
  words: TimedWord[],
  options: BrollSuggestionOptions,
): BrollSuggestion[] {
  const inClip = wordsInClip(words, options);
  const seenTerms = new Set<string>();
  const raw: RawSuggestion[] = [];
  inClip.forEach((word, index) => {
    const normalized = normalizeWord(word.word);
    const termEn = VISUAL_KEYWORDS[normalized];
    if (!termEn || seenTerms.has(normalized)) return;
    seenTerms.add(normalized);
    raw.push({
      start: word.start,
      duration: DEFAULT_BROLL_SUGGESTION_SECONDS,
      quote: excerptAround(inClip, index),
      termPt: word.word.trim().replace(/[^\p{L}\p{N} ]/gu, ""),
      termEn,
    });
  });
  return finalizeBrollSuggestions(raw, words, options, "local");
}

export function buildBrollSuggestionPrompt(
  words: TimedWord[],
  options: BrollSuggestionOptions,
): string {
  const inClip = wordsInClip(words, options);
  const timed = inClip.map((word) => `[${word.start.toFixed(1)}] ${word.word.trim()}`).join(" ");
  const max = Math.min(options.max ?? MAX_BROLL_SUGGESTIONS, MAX_BROLL_SUGGESTIONS);
  return [
    "Você sugere B-roll (imagem de apoio) para um corte de vídeo, a partir da transcrição com tempos em segundos.",
    `Identifique no máximo ${max} momentos em que uma imagem ilustra algo concreto que foi dito (ex.: falou “praia” → imagem de praia). Não invente temas que não aparecem na fala.`,
    "Responda SOMENTE com um array JSON, sem markdown, neste formato:",
    '[{"start": 12.5, "duration": 3, "quote": "trecho exato da fala", "termPt": "praia", "termEn": "beach"}]',
    `"start" é o segundo em que a palavra ilustrada é dita (entre ${options.clipStart.toFixed(1)} e ${options.clipEnd.toFixed(1)}), "duration" entre ${MIN_BROLL_SUGGESTION_SECONDS} e ${MAX_BROLL_SUGGESTION_SECONDS}, "quote" é um trecho curto copiado da transcrição, "termPt"/"termEn" são termos de busca para banco de imagens em português e inglês.`,
    "Se nenhum momento merecer B-roll, responda [].",
    `Transcrição: ${timed}`,
  ].join("\n");
}

/** Extrai o array JSON da resposta da IA (aceita cercas de código). */
export function parseBrollSuggestionsResponse(text: string): RawSuggestion[] {
  const cleaned = text.trim();
  const from = cleaned.search(/[{[]/);
  const to = cleaned.length;
  if (from < 0 || to <= from) {
    throw new GeminiJsonError(
      "A IA devolveu as sugestões em um formato inválido. Tente rodar de novo; se continuar, tente com um vídeo menor.",
    );
  }
  let parsed: unknown;
  try {
    parsed = parseGeminiJson(cleaned.slice(from, to));
  } catch {
    throw new GeminiJsonError(
      "A IA devolveu as sugestões em um formato inválido. Tente rodar de novo; se continuar, tente com um vídeo menor.",
    );
  }
  if (!Array.isArray(parsed)) {
    throw new GeminiJsonError(
      "A IA devolveu as sugestões em um formato inválido. Tente rodar de novo; se continuar, tente com um vídeo menor.",
    );
  }
  return parsed as RawSuggestion[];
}

export interface BrollSuggestionDeps {
  /** Chave Gemini do usuário; só vai para o Google, nunca para o nosso servidor. */
  geminiApiKey?: string | null;
  /** Provedor de texto injetável para testes (mock). */
  callText?: (prompt: string, signal?: AbortSignal) => Promise<string>;
}

export interface BrollSuggestionResult {
  suggestions: BrollSuggestion[];
  source: BrollSuggestionSource;
  /** Aviso em português quando a IA falhou e a análise local assumiu. */
  notice?: string;
}

async function callGeminiText(
  apiKey: string,
  prompt: string,
  signal?: AbortSignal,
): Promise<string> {
  const response = await comRodizioGemini(fetch, { timeoutMs: 30000 })(
    "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: {
            type: "ARRAY",
            items: {
              type: "OBJECT",
              properties: {
                start: { type: "NUMBER" },
                duration: { type: "NUMBER" },
                quote: { type: "STRING" },
                termPt: { type: "STRING" },
                termEn: { type: "STRING" },
              },
              required: ["start", "quote", "termPt", "termEn"],
            },
          },
          maxOutputTokens: 2048,
        },
      }),
      signal: signal ?? null,
    },
  );
  if (!response.ok) throw new Error(describeUserGeminiError(response.status));
  const payload = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  assertGeminiNotBlocked(payload);
  const text =
    payload.candidates?.[0]?.content?.parts
      ?.map((part) => part.text ?? "")
      .join("")
      .trim() ?? "";
  if (!text)
    throw new GeminiJsonError(
      "A IA devolveu as sugestões em um formato inválido. Tente rodar de novo; se continuar, tente com um vídeo menor.",
    );
  return text;
}
export async function suggestBrollFromSpeech(
  words: TimedWord[],
  options: BrollSuggestionOptions,
  deps: BrollSuggestionDeps = {},
): Promise<BrollSuggestionResult> {
  if (wordsInClip(words, options).length === 0) {
    throw new Error(
      "Este corte ainda não tem transcrição com tempos. Transcreva o vídeo para sugerir B-roll pela fala.",
    );
  }
  const apiKey = deps.geminiApiKey?.trim();
  if (apiKey || deps.callText) {
    try {
      const callText =
        deps.callText ??
        ((prompt: string, signal?: AbortSignal) =>
          callGeminiText(apiKey as string, prompt, signal));
      const text = await withGeminiJsonRetry(
        async (_attemptIndex, signal) => {
          const rawText = await callText(buildBrollSuggestionPrompt(words, options), signal);
          parseBrollSuggestionsResponse(rawText);
          return rawText;
        },
        { timeoutMs: 60_000, label: "o B-roll" },
      );
      const suggestions = finalizeBrollSuggestions(
        parseBrollSuggestionsResponse(text),
        words,
        options,
        "gemini",
      );
      if (suggestions.length > 0) return { suggestions, source: "gemini" };
      return {
        suggestions: suggestBrollLocally(words, options),
        source: "local",
        notice: "A IA não encontrou momentos claros; mostramos sugestões da análise local.",
      };
    } catch (error) {
      const local = suggestBrollLocally(words, options);
      if (local.length === 0) throw error;
      return {
        suggestions: local,
        source: "local",
        notice:
          "A IA ficou indisponível agora; mostramos sugestões da análise local por palavras-chave.",
      };
    }
  }
  return { suggestions: suggestBrollLocally(words, options), source: "local" };
}
