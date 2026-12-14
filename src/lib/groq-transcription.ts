// Passo 25: transcrição direta do navegador para a Groq com a chave do
// próprio usuário (Whisper, timestamps por palavra). A chave vai só no
// cabeçalho Authorization para a Groq: nunca para o nosso servidor, nunca
// em URL, log ou mensagem de erro (do corpo do erro só se extrai a mensagem do provedor, sanitizada, sem a chave).
import type { Segment } from "./clips";

export const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_TRANSCRIPTION_MODEL = "whisper-large-v3-turbo";

export class GroqTranscriptionError extends Error { readonly stage: string; readonly providerMessage: string | null; constructor(message: string, readonly status: number | null, details: { stage?: string; providerMessage?: string | null } = {}) { super(message); this.name = "GroqTranscriptionError"; this.stage = details.stage ?? "transcrição Groq"; this.providerMessage = details.providerMessage ? sanitizeGroqProviderMessage(details.providerMessage) : null; } }

export function describeGroqTranscriptionError(status: number | null): string {
  if (status === 401 || status === 403)
    return "A Groq recusou a sua chave (inválida ou sem permissão). Confira a chave Groq nas Configurações.";
  if (status === 429)
    return "A sua conta Groq atingiu o limite de uso no momento. Aguarde um pouco ou tente pelo servidor.";
  if (status === 413) return "A Groq recusou o áudio por tamanho. Tente pelo servidor.";
  if (status !== null && status >= 500)
    return "A Groq está indisponível no momento. Tente de novo ou pelo servidor.";
  if (status === null)
    return "Não foi possível falar com a Groq (rede). Verifique a conexão ou tente pelo servidor.";
  return "A Groq não conseguiu transcrever este trecho. Tente pelo servidor.";
}

export function buildGroqTranscriptionForm(blob: Blob, name: string): FormData {
  const form = new FormData();
  form.append("file", blob, name);
  form.append("model", GROQ_TRANSCRIPTION_MODEL);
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
    throw new GroqTranscriptionError(describeGroqTranscriptionError(502), 502, { stage: "leitura da resposta da transcrição Groq", providerMessage: extractGroqProviderMessage(payload) });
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
}): Promise<Segment | null> {
  const fetcher = args.fetcher ?? fetch;
  let res: Response;
  try {
    res = await fetcher(GROQ_TRANSCRIPTION_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${args.apiKey}` },
      body: buildGroqTranscriptionForm(args.blob, args.name),
      signal: args.signal ?? null,
    });
  } catch (error) {
    if (args.signal?.aborted || (error as Error)?.name === "AbortError") throw error;
    throw new GroqTranscriptionError(describeGroqTranscriptionError(null), null, { stage: `transcrição Groq (trecho ${args.chunkStart}–${args.chunkEnd}s)`, providerMessage: sanitizeGroqProviderMessage((error as Error)?.message ?? "", args.apiKey) || null });
  }
  if (!res.ok) { const body = await res.text().catch(() => ""); let payload: unknown = body; try { payload = JSON.parse(body); } catch { /* corpo em texto puro: usa como mensagem do provedor */ } const providerMessage = extractGroqProviderMessage(payload); throw new GroqTranscriptionError(describeGroqTranscriptionError(res.status), res.status, { stage: `transcrição Groq (trecho ${args.chunkStart}–${args.chunkEnd}s)`, providerMessage: providerMessage ? sanitizeGroqProviderMessage(providerMessage, args.apiKey) : null }); }
  const payload: unknown = await res.json().catch(() => null);
  return parseGroqTranscriptionResponse(payload, args.chunkStart, args.chunkEnd);
}


export function sanitizeGroqProviderMessage(message: string, apiKey?: string): string {
  let sanitized = message;
  if (apiKey) sanitized = sanitized.split(apiKey).join("[chave removida]");
  sanitized = sanitized
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [chave removida]")
    .replace(/\bgsk_[A-Za-z0-9_-]+\b/g, "[chave removida]")
    .replace(/\s+/g, " ")
    .trim();
  return sanitized.length > 500 ? `${sanitized.slice(0, 500)}…` : sanitized;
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
