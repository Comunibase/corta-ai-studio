import { GeminiFreeModelsExhaustedError } from "./gemini-models";
import { withGeminiTimeout } from "./gemini-timeout"; // Parser tolerante para respostas JSON do Gemini.
//
// Mesmo pedindo responseMimeType "application/json", o modelo às vezes
// devolve o JSON cercado por markdown (```json), com prosa antes/depois,
// vírgulas finais, aspas tipográficas ou truncado por limite de tokens
// (finishReason MAX_TOKENS). Um JSON.parse direto nesses casos virava o
// erro "Gemini retornou JSON inválido." para o usuário. Este módulo
// extrai o primeiro objeto/array balanceado, tenta reparos seguros e só
// então falha — com uma mensagem em português simples, sem diagnóstico cru.

export const GEMINI_JSON_USER_MESSAGE =
  "A IA respondeu num formato inesperado. Tente rodar de novo; se continuar, tente com um vídeo menor.";

export const GEMINI_BLOCKED_USER_MESSAGE =
  "A IA não conseguiu responder a este conteúdo. Tente rodar de novo ou usar outro trecho do vídeo.";

/** Erro de parse/formato da resposta do Gemini: vale tentar a chamada 1 vez mais. */
export class GeminiJsonError extends Error {
  readonly details?: GeminiErrorDetails | undefined;
  constructor(message: string = GEMINI_JSON_USER_MESSAGE, details?: GeminiErrorDetails) {
    super(message);
    this.details = details;
    this.name = "GeminiJsonError";
  }
}

const OPENING_QUOTES = new Set(['"', "\u201c", "\u2018"]);
const CLOSING_QUOTE: Record<string, string> = {
  '"': '"',
  "\u201c": "\u201d",
  "\u2018": "\u2019",
};

type ScanResult = {
  stack: string[];
  inString: boolean;
  quote: string;
  /** Índice do fechamento que balanceia a abertura, ou null se truncado. */
  endIndex: number | null;
  mismatched: boolean;
  commaIndexes: number[];
};

function scanJson(text: string, start: number): ScanResult {
  const stack: string[] = [];
  const commaIndexes: number[] = [];
  let inString = false;
  let quote = '"';
  for (let i = start; i < text.length; i++) {
    const char = text[i] ?? "";
    if (inString) {
      if (quote === '"' && char === "\\") i++;
      else if (char === (CLOSING_QUOTE[quote] ?? '"')) inString = false;
      continue;
    }
    if (OPENING_QUOTES.has(char)) {
      inString = true;
      quote = char;
    } else if (char === "{" || char === "[") {
      stack.push(char);
    } else if (char === "}" || char === "]") {
      const open = stack.pop();
      if ((char === "}" && open !== "{") || (char === "]" && open !== "[")) {
        return { stack, inString, quote, endIndex: null, mismatched: true, commaIndexes };
      }
      if (stack.length === 0) {
        return { stack, inString, quote, endIndex: i, mismatched: false, commaIndexes };
      }
    } else if (char === ",") {
      commaIndexes.push(i);
    }
  }
  return { stack, inString, quote, endIndex: null, mismatched: false, commaIndexes };
}

/** Remove vírgulas finais (antes de } ou ]) fora de strings. */
function removeTrailingCommas(text: string): string {
  let out = "";
  let inString = false;
  let quote = '"';
  for (let i = 0; i < text.length; i++) {
    const char = text[i] ?? "";
    if (inString) {
      out += char;
      if (quote === '"' && char === "\\" && i + 1 < text.length) out += text[++i];
      else if (char === (CLOSING_QUOTE[quote] ?? '"')) inString = false;
      continue;
    }
    if (OPENING_QUOTES.has(char)) {
      inString = true;
      quote = char;
      out += char;
      continue;
    }
    if (char === ",") {
      let next = i + 1;
      while (next < text.length && /\s/.test(text[next] ?? "")) next++;
      if (text[next] === "}" || text[next] === "]") continue;
    }
    out += char;
  }
  return out;
}

/** Troca aspas tipográficas por aspas retas (só como tentativa de reparo). */
function normalizeTypographicQuotes(text: string): string {
  return text.replace(/[\u201c\u201d\u2018\u2019\u00ab\u00bb]/g, '"');
}

/**
 * Fecha estruturas abertas de um JSON truncado: encerra a string em curso,
 * descarta vírgula pendente e fecha objetos/arrays na ordem inversa.
 * Retorna null quando o texto está desbalanceado de forma irreparável.
 */
function closeTruncated(text: string): string | null {
  const scan = scanJson(text, 0);
  if (scan.mismatched) return null;
  let result = text;
  if (scan.inString) {
    if (result.endsWith("\\")) result = result.slice(0, -1);
    result += CLOSING_QUOTE[scan.quote] ?? '"';
  } else {
    result = result.trimEnd();
    if (result.endsWith(",")) result = result.slice(0, -1);
    else if (result.endsWith(":")) result += "null";
  }
  for (let i = scan.stack.length - 1; i >= 0; i--) {
    result += scan.stack[i] === "{" ? "}" : "]";
  }
  return result;
}

function repairVariants(candidate: string): string[] {
  const variants: string[] = [];
  const add = (value: string | null) => {
    if (value && !variants.includes(value)) variants.push(value);
  };
  add(candidate);
  add(removeTrailingCommas(candidate));
  add(normalizeTypographicQuotes(removeTrailingCommas(candidate)));
  const closed = closeTruncated(candidate);
  add(closed);
  if (closed) {
    add(removeTrailingCommas(closed));
    add(normalizeTypographicQuotes(removeTrailingCommas(closed)));
  }
  // Truncado no meio de um elemento (ex.: chave sem valor): descarta o
  // elemento incompleto cortando na última vírgula fora de string e fecha
  // o restante. Repete algumas vezes para salvar o prefixo completo.
  let rest = candidate;
  for (let attempt = 0; attempt < 20; attempt++) {
    const scan = scanJson(rest, 0);
    const lastComma = scan.commaIndexes[scan.commaIndexes.length - 1];
    if (lastComma === undefined) break;
    rest = rest.slice(0, lastComma);
    const closedRest = closeTruncated(rest);
    add(closedRest);
    if (closedRest) add(normalizeTypographicQuotes(removeTrailingCommas(closedRest)));
  }
  return variants;
}

/**
 * Faz parse da resposta do Gemini tolerando cercas markdown, prosa ao
 * redor, vírgulas finais, aspas tipográficas e truncamento. Lança
 * GeminiJsonError (mensagem amigável) para resposta vazia ou irreparável.
 */
export function parseGeminiJson<T = unknown>(text: unknown): T {
  if (typeof text !== "string" || !text.trim())
    throw new GeminiJsonError(
      GEMINI_JSON_USER_MESSAGE,
      geminiDetailsFromText("parse do JSON da IA", text),
    );
  const clean = text.replace(/^\uFEFF/, "");
  const start = clean.search(/[{[]/);
  if (start < 0)
    throw new GeminiJsonError(
      GEMINI_JSON_USER_MESSAGE,
      geminiDetailsFromText("parse do JSON da IA", text),
    );
  const scan = scanJson(clean, start);
  const candidate =
    scan.endIndex !== null
      ? clean.slice(start, scan.endIndex + 1)
      : clean.slice(start).replace(/```\s*$/, "");
  for (const variant of repairVariants(candidate)) {
    try {
      return JSON.parse(variant) as T;
    } catch {
      // tenta o próximo reparo
    }
  }
  throw new GeminiJsonError(
    GEMINI_JSON_USER_MESSAGE,
    geminiDetailsFromText("parse do JSON da IA", text),
  );
}

/** Versão que devolve null em vez de lançar, para fallbacks locais. */
export function tryParseGeminiJson<T = unknown>(text: unknown): T | null {
  try {
    return parseGeminiJson<T>(text);
  } catch {
    return null;
  }
}

const BLOCKED_FINISH_REASONS = new Set([
  "SAFETY",
  "RECITATION",
  "BLOCKLIST",
  "PROHIBITED_CONTENT",
  "SPII",
  "IMAGE_SAFETY",
  "IMAGE_PROHIBITED_CONTENT",
]);

/**
 * Lança GeminiJsonError quando o Gemini bloqueou a resposta
 * (promptFeedback.blockReason ou finishReason de segurança). MAX_TOKENS
 * não lança aqui de propósito: o parser tenta reparar o JSON truncado e,
 * se não conseguir, o erro de parse dispara a nova tentativa.
 */
export function assertGeminiNotBlocked(payload: unknown): void {
  if (!payload || typeof payload !== "object") return;
  const data = payload as {
    promptFeedback?: { blockReason?: unknown };
    candidates?: Array<{ finishReason?: unknown }>;
  };
  const blockReason = data.promptFeedback?.blockReason;
  if (
    typeof blockReason === "string" &&
    blockReason &&
    blockReason !== "BLOCK_REASON_UNSPECIFIED"
  ) {
    throw new GeminiJsonError(GEMINI_BLOCKED_USER_MESSAGE, {
      stage: "resposta bloqueada pela IA",
      finishReason: blockReason,
      responseLength: 0,
      responsePreview: "",
    });
  }
  const finishReason = data.candidates?.[0]?.finishReason;
  if (typeof finishReason === "string" && BLOCKED_FINISH_REASONS.has(finishReason)) {
    throw new GeminiJsonError(GEMINI_BLOCKED_USER_MESSAGE, {
      stage: "resposta bloqueada pela IA",
      finishReason,
      responseLength: 0,
      responsePreview: "",
    });
  }
}

/**
 * Executa a chamada ao Gemini e, se a resposta vier em formato inválido
 * (GeminiJsonError), tenta automaticamente mais 1 vez antes de desistir.
 * Outros erros (rede, chave, HTTP) não são repetidos aqui.
 */
export interface GeminiJsonRetryOptions {
  timeoutMs?: number;
  label?: string;
  signal?: AbortSignal | undefined;
}
export const GEMINI_JSON_RETRY_DEFAULT_TIMEOUT_MS = 60_000;
export async function withGeminiJsonRetry<T>(
  attempt: (attemptIndex: number, signal: AbortSignal) => Promise<T>,
  options: GeminiJsonRetryOptions = {},
): Promise<T> {
  try {
    return await withGeminiTimeout(
      options.label ?? "a geração com IA",
      options.timeoutMs ?? GEMINI_JSON_RETRY_DEFAULT_TIMEOUT_MS,
      (signal) => attempt(0, signal),
      options.signal,
    );
  } catch (error) {
    if (error instanceof GeminiFreeModelsExhaustedError) throw error;
    if (!(error instanceof GeminiJsonError)) throw error;
    return withGeminiTimeout(
      options.label ?? "a geração com IA",
      options.timeoutMs ?? GEMINI_JSON_RETRY_DEFAULT_TIMEOUT_MS,
      (signal) => attempt(1, signal),
      options.signal,
    );
  }
}

/** Diagnóstico copiável do erro da IA: sem chave e sem a transcrição inteira. */
export type GeminiErrorDetails = {
  stage: string;
  finishReason?: string | undefined;
  responseLength?: number | undefined;
  responsePreview?: string | undefined;
  detail?: string | undefined;
  attempts?: string[] | undefined;
};

export function geminiDetailsFromText(
  stage: string,
  text: unknown,
  finishReason?: string,
  detail?: string,
): GeminiErrorDetails {
  const raw = typeof text === "string" ? text : "";
  return {
    stage,
    finishReason,
    responseLength: raw.length,
    responsePreview: raw.slice(0, 300),
    detail,
  };
}

export function getGeminiErrorDetails(error: unknown): GeminiErrorDetails | null {
  if (error instanceof GeminiJsonError) return error.details ?? null;
  if (error instanceof Error && error.name === "GeminiTimeoutError")
    return { stage: "seleção de cortes", detail: (error as { details?: string }).details };
  if (error && typeof error === "object" && "details" in error) {
    const details = (error as { details?: unknown }).details;
    if (details && typeof details === "object" && "stage" in details) {
      return details as GeminiErrorDetails;
    }
  }
  return null;
}

export function formatGeminiErrorDetails(details: GeminiErrorDetails): string {
  const preview = (details.responsePreview ?? "")
    .slice(0, 300)
    .replace(/AIza[0-9A-Za-z_-]+/g, "[chave removida]");
  const lines = [
    "Detalhes do erro da IA (CortaAI Studio)",
    `Etapa: ${details.stage}`,
    `finishReason: ${details.finishReason ?? "não informado"}`,
    `Tamanho da resposta: ${details.responseLength ?? preview.length} caracteres`,
  ];
  if (details.attempts?.length) {
    lines.push("Tentativas:", ...details.attempts.map((attempt) => `- ${attempt}`));
  }
  if (details.detail) lines.push(`Detalhe: ${details.detail}`);
  lines.push("Primeiros 300 caracteres da resposta da IA:", preview || "(resposta vazia)");
  return lines.join("\n");
}

/**
 * Salvamento parcial: extrai todos os objetos JSON completos e balanceados
 * do texto, mesmo quando o objeto/array externo veio truncado (MAX_TOKENS).
 * Objetos internos também podem aparecer; quem chama filtra os válidos.
 */
export function salvageCompleteJsonObjects(text: string): unknown[] {
  const salvaged: unknown[] = [];
  for (let i = 0; i < text.length && salvaged.length < 50; i++) {
    if (text[i] !== "{") continue;
    const scan = scanJson(text, i);
    if (scan.endIndex === null) continue;
    try {
      salvaged.push(JSON.parse(normalizeTypographicQuotes(text.slice(i, scan.endIndex + 1))));
      i = scan.endIndex;
    } catch {
      // objeto balanceado mas inválido: segue procurando os próximos
    }
  }
  return salvaged;
}
