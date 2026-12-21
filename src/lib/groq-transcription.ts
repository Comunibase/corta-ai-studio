// Passo 25: transcrição direta do navegador para a Groq com a chave do
// próprio usuário (Whisper, timestamps por palavra). A chave vai só no
// cabeçalho Authorization para a Groq: nunca para o nosso servidor, nunca
// em URL, log ou mensagem de erro (do corpo do erro só se extrai a mensagem do provedor, sanitizada, sem a chave).
import type { Segment } from "./clips";

export const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
import { GROQ_WHISPER_MODELS } from "./groq-models";
import type { GroqWhisperModel } from "./groq-models";

export type { GroqWhisperModel } from "./groq-models";

export const GROQ_TRANSCRIPTION_MODEL: GroqWhisperModel = GROQ_WHISPER_MODELS[0];

// Passo 59: a conta gratuita da Groq permite 10 pedidos/min neste modelo.
// Espaçar o início dos pedidos evita estourar o limite no meio do vídeo.
export const GROQ_MIN_REQUEST_INTERVAL_MS = 6_500;
export const GROQ_MAX_RATE_LIMIT_WAIT_MS = 90_000;
export const GROQ_MAX_RATE_LIMIT_RETRIES = 5;

export class GroqTranscriptionError extends Error {
  readonly stage: string;
  readonly providerMessage: string | null;
  readonly model: GroqWhisperModel | null;
  readonly providerCode: string | null;
  readonly retryAfterMs: number | null;

  constructor(
    message: string,
    readonly status: number | null,
    details: {
      stage?: string;
      providerMessage?: string | null;
      retryAfterMs?: number | null;
      model?: GroqWhisperModel | null;
      providerCode?: string | null;
    } = {},
  ) {
    super(message);
    this.name = "GroqTranscriptionError";
    this.stage = details.stage ?? "transcrição Groq";
    this.providerMessage = details.providerMessage
      ? sanitizeGroqProviderMessage(details.providerMessage)
      : null;
    this.retryAfterMs = details.retryAfterMs ?? null;
    this.model = details.model ?? null;
    this.providerCode = details.providerCode ?? null;
  }
}

function parseDurationMs(value: string): number | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  if (/^[0-9]+([.][0-9]+)?$/.test(text)) return Math.round(Number(text) * 1000);
  let total = 0;
  let matched = false;
  const pattern = /([0-9]+(?:[.][0-9]+)?)(ms|s|m|h)/g;
  let part = pattern.exec(text);
  while (part) {
    matched = true;
    const amount = Number(part[1]);
    const unit = part[2];
    total += amount * (unit === "ms" ? 1 : unit === "s" ? 1000 : unit === "m" ? 60_000 : 3_600_000);
    part = pattern.exec(text);
  }
  return matched ? Math.round(total) : null;
}

/**
 * Tempo de espera que a Groq sugere no 429: cabeçalho retry-after,
 * x-ratelimit-reset-requests ou o "try again in Xs" da mensagem.
 * O texto cru do provedor nunca vai para a tela; só o número é usado.
 */
export function parseGroqRetryAfterMs(input: {
  retryAfter?: string | null;
  resetRequests?: string | null;
  providerMessage?: string | null;
  now?: number;
}): number | null {
  const retryAfter = input.retryAfter?.trim();
  if (retryAfter) {
    const parsed = parseDurationMs(retryAfter);
    if (parsed !== null) return parsed;
    const date = Date.parse(retryAfter);
    if (!Number.isNaN(date)) return Math.max(0, date - (input.now ?? Date.now()));
  }
  const reset = input.resetRequests?.trim();
  if (reset) {
    const parsed = parseDurationMs(reset);
    if (parsed !== null) return parsed;
  }
  const match = /try again in ([0-9hms. ]+)/i.exec(input.providerMessage ?? "");
  if (match) {
    const parsed = parseDurationMs(match[1] ?? "");
    if (parsed !== null) return parsed;
  }
  return null;
}

/** Espera crescente entre tentativas no 429, respeitando o tempo sugerido. */
export function groqRateLimitDelayMs(
  attempt: number,
  retryAfterMs: number | null | undefined,
): number {
  const backoff = Math.min(60_000, 10_000 * 2 ** attempt);
  return Math.max(backoff, (retryAfterMs ?? 0) + 500);
}

export function isGroqRateLimitError(error: unknown): error is GroqTranscriptionError {
  return error instanceof GroqTranscriptionError && error.status === 429;
}

export type RequestPacer = { waitTurn: (signal?: AbortSignal) => Promise<number> };

/**
 * Fila que espaça o início dos pedidos (10/min na conta gratuita = um a
 * cada 6s; usamos 6,5s de margem). Cada chamada reserva o seu horário na
 * ordem em que chega, mesmo com vários trechos esperando.
 */
export function createRequestPacer(
  minIntervalMs: number,
  deps: {
    now?: () => number;
    sleep?: (ms: number, signal?: AbortSignal) => Promise<void>;
  } = {},
): RequestPacer {
  const now = deps.now ?? (() => Date.now());
  const sleep =
    deps.sleep ??
    ((ms: number, signal?: AbortSignal) =>
      new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
          reject(signal.reason ?? new Error("Cancelado"));
          return;
        }
        const onAbort = () => {
          clearTimeout(timer);
          reject(signal?.reason ?? new Error("Cancelado"));
        };
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", onAbort);
          resolve();
        }, ms);
        signal?.addEventListener("abort", onAbort, { once: true });
      }));
  let nextAvailableAt = 0;
  return {
    async waitTurn(signal) {
      if (signal?.aborted) throw signal.reason ?? new Error("Cancelado");
      const current = now();
      const startAt = Math.max(current, nextAvailableAt);
      nextAvailableAt = startAt + minIntervalMs;
      const waitMs = startAt - current;
      if (waitMs > 0) await sleep(waitMs, signal);
      if (signal?.aborted) throw signal.reason ?? new Error("Cancelado");
      return waitMs;
    },
  };
}

export function describeGroqTranscriptionError(status: number | null): string {
  if (status === 401 || status === 403)
    return "A Groq recusou a sua chave (inválida ou sem permissão). Confira a chave Groq nas Configurações.";
  if (status === 429)
    return "A Groq pediu para aguardar: o limite de pedidos por minuto da sua chave foi atingido. Os trechos já transcritos estão salvos; aguarde um pouco e continue de onde parou, ou tente pelo servidor.";
  if (status === 413) return "A Groq recusou o áudio por tamanho. Tente pelo servidor.";
  if (status !== null && status >= 500)
    return "A Groq está indisponível no momento. Tente de novo ou pelo servidor.";
  if (status === null)
    return "Não foi possível falar com a Groq (rede). Verifique a conexão ou tente pelo servidor.";
  return "A Groq não conseguiu transcrever este trecho. Tente pelo servidor.";
}

export function buildGroqTranscriptionForm(
  blob: Blob,
  name: string,
  model: GroqWhisperModel = GROQ_TRANSCRIPTION_MODEL,
): FormData {
  const form = new FormData();
  form.append("file", blob, name);
  form.append("model", model);
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  return form;
}

type GroqWord = { word: string; start: number; end: number };

function validWords(payload: unknown): GroqWord[] {
  if (!payload || typeof payload !== "object") return [];
  const words = (payload as { words?: unknown }).words;
  if (!Array.isArray(words)) return [];
  const out: GroqWord[] = [];
  for (const item of words) {
    if (!item || typeof item !== "object") continue;
    const { word, start, end } = item as Record<string, unknown>;
    if (typeof word !== "string" || !word.trim()) continue;
    if (typeof start !== "number" || typeof end !== "number") continue;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    out.push({ word: word.trim(), start, end });
  }
  return out;
}

/**
 * Converte a resposta verbose_json da Groq (tempos relativos ao bloco) no
 * mesmo Segment que o fluxo do servidor produz, deslocando pelos tempos do
 * bloco e limitando às bordas dele. Sem palavras válidas, usa o texto com as
 * bordas do bloco; sem texto, retorna null (trecho silencioso).
 */
export function parseGroqTranscriptionResponse(
  payload: unknown,
  chunkStart: number,
  chunkEnd: number,
): Segment | null {
  if (!payload || typeof payload !== "object") {
    throw new GroqTranscriptionError(describeGroqTranscriptionError(502), 502, {
      stage: "leitura da resposta da transcrição Groq",
      providerMessage: extractGroqProviderMessage(payload),
    });
  }
  const words = validWords(payload)
    .map((w) => ({
      word: w.word,
      start: Math.min(Math.max(chunkStart + w.start, chunkStart), chunkEnd),
      end: Math.min(Math.max(chunkStart + w.end, chunkStart), chunkEnd),
    }))
    .filter((w) => w.end > w.start);
  if (words.length > 0) {
    return {
      start: words[0]!.start,
      end: words[words.length - 1]!.end,
      text: words.map((w) => w.word).join(" "),
    };
  }
  const text = (payload as { text?: unknown }).text;
  if (typeof text === "string" && text.trim()) {
    return { start: chunkStart, end: chunkEnd, text: text.trim() };
  }
  return null;
}

export async function transcribeBlobWithGroq(args: {
  blob: Blob;
  name: string;
  apiKey: string;
  chunkStart: number;
  chunkEnd: number;
  signal?: AbortSignal;
  fetcher?: typeof fetch;
  model?: GroqWhisperModel;
}): Promise<Segment | null> {
  const fetcher = args.fetcher ?? fetch;
  let res: Response;
  try {
    res = await fetcher(GROQ_TRANSCRIPTION_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${args.apiKey}` },
      body: buildGroqTranscriptionForm(
        args.blob,
        args.name,
        args.model ?? GROQ_TRANSCRIPTION_MODEL,
      ),
      signal: args.signal ?? null,
    });
  } catch (error) {
    if (args.signal?.aborted || (error as Error)?.name === "AbortError") throw error;
    throw new GroqTranscriptionError(describeGroqTranscriptionError(null), null, {
      stage: `transcrição Groq (trecho ${args.chunkStart}–${args.chunkEnd}s)`,
      providerMessage:
        sanitizeGroqProviderMessage((error as Error)?.message ?? "", args.apiKey) || null,
    });
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let payload: unknown = body;
    try {
      payload = JSON.parse(body);
    } catch {
      /* corpo em texto puro: usa como mensagem do provedor */
    }
    const providerMessage = extractGroqProviderMessage(payload);
    const providerCode = extractGroqProviderCode(payload);
    throw new GroqTranscriptionError(describeGroqTranscriptionError(res.status), res.status, {
      stage: "transcrição Groq (trecho " + args.chunkStart + "–" + args.chunkEnd + "s)",
      providerMessage: providerMessage
        ? sanitizeGroqProviderMessage(providerMessage, args.apiKey)
        : null,
      model: args.model ?? GROQ_TRANSCRIPTION_MODEL,
      providerCode,
      retryAfterMs: parseGroqRetryAfterMs({
        retryAfter: res.headers.get("retry-after"),
        resetRequests: res.headers.get("x-ratelimit-reset-requests"),
        providerMessage,
      }),
    });
  }
  const payload: unknown = await res.json().catch(() => null);
  return parseGroqTranscriptionResponse(payload, args.chunkStart, args.chunkEnd);
}

export function sanitizeGroqProviderMessage(message: string, apiKey?: string): string {
  let sanitized = message;
  if (apiKey) sanitized = sanitized.split(apiKey).join("[chave removida]");
  sanitized = sanitized
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [chave removida]")
    .replace(/\bgsk_[A-Za-z0-9_-]+\b/g, "[chave removida]")
    .replace(/\borg_[A-Za-z0-9_-]+\b/g, "[organização removida]")
    .replace(/\s+/g, " ")
    .trim();
  return sanitized.length > 500 ? `${sanitized.slice(0, 500)}…` : sanitized;
}

export function extractGroqProviderCode(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const record = body as Record<string, unknown>;
  const error =
    record["error"] && typeof record["error"] === "object"
      ? (record["error"] as Record<string, unknown>)
      : null;
  const code = error?.["code"] ?? record["code"];
  if (typeof code !== "string") return null;
  const limpo = code.trim();
  return /^[\w.-]{1,80}$/.test(limpo) ? limpo : null;
}

export function extractGroqProviderMessage(payload: unknown): string | null {
  if (typeof payload === "string") return payload.trim() ? payload : null;
  if (!payload || typeof payload !== "object") return null;
  const record = payload as { error?: unknown; message?: unknown };
  if (typeof record.message === "string" && record.message.trim()) return record.message;
  if (typeof record.error === "string" && record.error.trim()) return record.error;
  if (record.error && typeof record.error === "object") {
    const nested = (record.error as { message?: unknown }).message;
    if (typeof nested === "string" && nested.trim()) return nested;
  }
  return null;
}

export function formatGroqErrorDetails(error: GroqTranscriptionError): string {
  return [
    "Erro na transcrição com a chave Groq",
    `Etapa: ${error.stage}`,
    `Status HTTP: ${error.status ?? "sem resposta (rede)"}`,
    `Mensagem: ${error.message}`,
    `Mensagem do provedor: ${error.providerMessage ?? "não informada"}`,
  ].join(String.fromCharCode(10));
}
