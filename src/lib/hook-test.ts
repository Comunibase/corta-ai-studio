import { resolveUserApiKey } from "./api-keys";
import {
  GEMINI_HOOK_PHRASE_MAX_OUTPUT_TOKENS,
  GEMINI_HOOK_PHRASE_MODEL,

} from "./gemini-hook-phrase"; import { assertGeminiNotBlocked, GeminiJsonError, parseGeminiJson, withGeminiJsonRetry } from "./gemini-json";

// Passo 36 — testar dois ganchos (Premium, sem bloquear o uso).
// O Gancho B fica guardado à parte, por corte, e só vira o gancho oficial
// quando o usuário clica em "Usar este gancho" no editor.

export type HookVariant = "a" | "b";
export type HookBSource = "ai" | "local" | "manual";

export const HOOK_B_MAX_CHARS = 80;
export const HOOK_B_MAX_WORDS = 8;
export const HOOK_TEST_STORAGE_PREFIX = "corta:hook-test:";

export interface StoredHookB {
  phrase: string;
  source: HookBSource;
  updatedAt: number;
}

export interface HookTestStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export interface SecondHookInput {
  title: string;
  currentHook: string;
  transcript?: string;
}

export interface SecondHookResult {
  phrase: string;
  source: HookBSource;
  notice: string;
}

/** Limpa uma frase de gancho: sem aspas, hashtags ou espaços duplicados. */
export function cleanHookPhrase(value: string): string {
  return value
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .replace(/#\S+/g, "")    .replace(/["'“”‘’]/g, "")
    .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Normaliza para comparar se duas frases são "a mesma" (sem acento/pontuação). */
export function normalizeHookForCompare(value: string): string {
  return cleanHookPhrase(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Valida a segunda frase. Devolve a frase limpa ou lança um erro em
 * português, pronto para mostrar no editor sem travar nada.
 */
export function validateSecondHookPhrase(value: string, currentHook: string): string {
  const phrase = cleanHookPhrase(value);
  if (!phrase) {
    throw new Error("Escreva ou gere uma frase para o Gancho B antes de continuar.");
  }
  if (phrase.length > HOOK_B_MAX_CHARS) {
    throw new Error(`O Gancho B precisa ter no máximo ${HOOK_B_MAX_CHARS} caracteres.`);
  }
  if (normalizeHookForCompare(phrase) === normalizeHookForCompare(currentHook)) {
    throw new Error("O Gancho B ficou igual ao gancho atual. Mude o ângulo para testar de verdade.");
  }
  return phrase;
}

/** Erro em português do par A/B, ou null quando dá para exportar as duas. */
export function hookPairError(hookA: string, hookB: string): string | null {
  if (!cleanHookPhrase(hookA)) {
    return "O Gancho A está vazio. Escreva a frase atual antes de exportar as duas versões.";
  }
  try {
    validateSecondHookPhrase(hookB, hookA);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : "Confira os dois ganchos antes de exportar.";
  }
}

/**
 * Lê a resposta do provedor (texto puro ou JSON) e valida a segunda frase.
 * Aceita { hookPhrase }, { phrase } ou { ganchoB }.
 */
export function parseSecondHookPhrase(raw: unknown, currentHook: string): string {
  let text = "";
  if (typeof raw === "string") {
    const fenced = raw.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
    if (/[{[]/.test(fenced)) {
      try {
        return parseSecondHookPhrase(parseGeminiJson(fenced), currentHook);
      } catch (error) {
        if (error instanceof Error && /Gancho B|igual ao gancho/.test(error.message)) throw error;
        text = fenced;
      }
    } else {
      text = fenced;
    }
  } else if (raw && typeof raw === "object") {
    const record = raw as Record<string, unknown>;
    const candidate = record["hookPhrase"] ?? record["phrase"] ?? record["ganchoB"];
    text = typeof candidate === "string" ? candidate : "";
  }
  const firstLine = text.split(/\r?\n/).map((line) => line.trim()).find(Boolean) ?? "";
  return validateSecondHookPhrase(firstLine, currentHook);
}

function truncateWords(value: string, maxWords: number): string {
  return cleanHookPhrase(value).split(" ").filter(Boolean).slice(0, maxWords).join(" ");
}

/**
 * Variação local simples, sem IA: inverte o ângulo do gancho atual
 * (pergunta vira afirmação e vice-versa) a partir do título/gancho.
 */
export function localSecondHook(input: SecondHookInput): string {
  const current = cleanHookPhrase(input.currentHook);
  const title = cleanHookPhrase(input.title);
  const base = truncateWords(
    title && normalizeHookForCompare(title) !== normalizeHookForCompare(current)
      ? title
      : current.replace(/[?!.]+$/, ""),
    6,
  );
  const lowerBase = base ? base.charAt(0).toLowerCase() + base.slice(1) : "";
  const candidate = current.endsWith("?")
    ? `Olha só: ${lowerBase || "isso muda tudo"}`
    : `Você já viu ${lowerBase || "isso de perto"}?`;
  try {
    return validateSecondHookPhrase(truncateWords(candidate, HOOK_B_MAX_WORDS), current);
  } catch {
    return current.endsWith("?") ? "É isso que muda tudo" : "Você já parou pra pensar nisso?";
  }
}

/** Nome do arquivo de cada versão, a partir do nome atual da exportação. */
export function hookVersionFileName(baseFileName: string, variant: HookVariant): string {
  const trimmed = baseFileName.trim() || "corta-corte.mp4";
  const match = trimmed.match(/^(.*?)(\.[a-z0-9]+)$/i);
  const stem = (match?.[1] ?? trimmed).replace(/-gancho-[ab]$/i, "");
  const extension = match?.[2]?.toLowerCase() ?? ".mp4";
  return `${stem}-gancho-${variant}${extension}`;
}

export function hookTestStorageKey(clipId: string): string {
  return `${HOOK_TEST_STORAGE_PREFIX}${clipId}`;
}

/** Lê o Gancho B guardado; qualquer conteúdo inválido vira null. */
export function parseStoredHookB(raw: string | null): StoredHookB | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredHookB>;
    const phrase = typeof parsed.phrase === "string" ? cleanHookPhrase(parsed.phrase) : "";
    if (!phrase || phrase.length > HOOK_B_MAX_CHARS) return null;
    const source: HookBSource =
      parsed.source === "ai" || parsed.source === "local" ? parsed.source : "manual";
    return {
      phrase,
      source,
      updatedAt: typeof parsed.updatedAt === "number" ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

function defaultStorage(): HookTestStorage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function loadHookB(
  clipId: string,
  storage: HookTestStorage | null = defaultStorage(),
): StoredHookB | null {
  if (!clipId || !storage) return null;
  try {
    return parseStoredHookB(storage.getItem(hookTestStorageKey(clipId)));
  } catch {
    return null;
  }
}

/** Guarda o Gancho B à parte; nunca mexe no gancho salvo do corte. */
export function saveHookB(
  clipId: string,
  phrase: string,
  source: HookBSource,
  storage: HookTestStorage | null = defaultStorage(),
  now: number = Date.now(),
): StoredHookB | null {
  if (!clipId || !storage) return null;
  const clean = cleanHookPhrase(phrase);
  try {
    if (!clean) {
      storage.removeItem(hookTestStorageKey(clipId));
      return null;
    }
    const stored: StoredHookB = { phrase: clean, source, updatedAt: now };
    storage.setItem(hookTestStorageKey(clipId), JSON.stringify(stored));
    return stored;
  } catch {
    return null;
  }
}

export function buildSecondHookPromptBody(input: SecondHookInput) {
  const transcript = (input.transcript ?? "").trim().slice(0, 4000);
  return {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: [
              "Você cria ganchos curtos para cortes de vídeo em português do Brasil.",
              `Título do corte: ${input.title.trim() || "(sem título)"}`,
              `Gancho atual (Gancho A): ${input.currentHook.trim() || "(sem gancho)"}`,
              transcript ? `Transcrição do trecho: ${transcript}` : "",
              "Sugira UMA segunda frase de gancho (Gancho B), diferente da atual em ângulo:",
              "se o Gancho A é uma pergunta, faça uma afirmação forte; se é uma afirmação, faça uma pergunta.",
              `A frase deve ter no máximo ${HOOK_B_MAX_WORDS} palavras e ${HOOK_B_MAX_CHARS} caracteres, sem hashtags e sem aspas.`,
              'Responda somente com JSON no formato {"hookPhrase":"..."}.',
            ]
              .filter(Boolean)
              .join("\n"),
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.8,
      maxOutputTokens: GEMINI_HOOK_PHRASE_MAX_OUTPUT_TOKENS,
      responseMimeType: "application/json", responseSchema: { type: "OBJECT", properties: { hookPhrase: { type: "STRING" } }, required: ["hookPhrase"] },
    },
  };
}

function extractGeminiText(data: unknown): string {   const candidates = (data as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> })?.candidates;   return candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? ""; }  export interface GenerateSecondHookOptions {
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

/**
 * Sugere o Gancho B com a chave Gemini do usuário (padrão do Passo 25).
 * Sem chave, devolve a variação local avisando o caminho usado.
 */
export async function generateSecondHook(
  input: SecondHookInput,
  options: GenerateSecondHookOptions = {},
): Promise<SecondHookResult> {
  const apiKey = options.apiKey === undefined ? resolveUserApiKey("gemini") : options.apiKey;
  if (!apiKey) {
    return {
      phrase: localSecondHook(input),
      source: "local",
      notice:
        "Sem chave Gemini cadastrada, gerei uma variação local simples a partir do título/gancho atual. Você também pode escrever o Gancho B manualmente.",
    };
  }
  const fetchImpl = options.fetchImpl ?? fetch; return withGeminiJsonRetry(async (_attemptIndex, signal) => {
  let response: Response;
  try {
    response = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_HOOK_PHRASE_MODEL}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify(buildSecondHookPromptBody(input)),
        signal,
      },
    );
  } catch (error) { if (error instanceof Error && (error.name === "AbortError" || error.name === "GeminiTimeoutError")) throw error;
    throw new Error(
      "Não consegui falar com o Gemini agora. Confira sua conexão ou escreva o Gancho B manualmente.",
    );
  }
  if (!response.ok) {
    throw new Error(
      response.status === 400 || response.status === 403
        ? "O Gemini recusou a chave cadastrada. Confira a chave nas configurações ou escreva o Gancho B manualmente."
        : "O Gemini não respondeu como esperado. Tente de novo ou gere uma variação local.",
    );
  }
  let data: unknown;
  try {
    data = await response.clone().json().catch(() => { throw new GeminiJsonError("A resposta da IA veio ilegível. Tente gerar de novo."); });
  } catch {
    throw new GeminiJsonError("A resposta do Gemini veio ilegível. Tente de novo ou escreva o Gancho B manualmente.");
  }
  return {
    phrase: (() => { assertGeminiNotBlocked(data); try { return parseSecondHookPhrase(extractGeminiText(data), input.currentHook); } catch (error) { throw new GeminiJsonError(error instanceof Error ? error.message : undefined); } })(),
    source: "ai",
    notice: "Gancho B sugerido com IA usando a sua chave Gemini. Edite à vontade antes de exportar.", }; }, { timeoutMs: 45_000, label: "o gancho", signal: options.signal });
}
