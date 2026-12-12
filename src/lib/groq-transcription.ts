// Passo 25: transcrição direta do navegador para a Groq com a chave do
// próprio usuário (Whisper, timestamps por palavra). A chave vai só no
// cabeçalho Authorization para a Groq: nunca para o nosso servidor, nunca
// em URL, log ou mensagem de erro (o corpo do erro do provedor é descartado).
import type { Segment } from "./clips";

export const GROQ_TRANSCRIPTION_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
export const GROQ_TRANSCRIPTION_MODEL = "whisper-large-v3-turbo";

export class GroqTranscriptionError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "GroqTranscriptionError";
  }
}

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
    throw new GroqTranscriptionError(describeGroqTranscriptionError(502), 502);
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
    throw new GroqTranscriptionError(describeGroqTranscriptionError(null), null);
  }
  if (!res.ok) {
    throw new GroqTranscriptionError(describeGroqTranscriptionError(res.status), res.status);
  }
  const payload: unknown = await res.json().catch(() => null);
  return parseGroqTranscriptionResponse(payload, args.chunkStart, args.chunkEnd);
}
