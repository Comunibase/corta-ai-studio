import { createParser } from "eventsource-parser";

import { encodeWav } from "./audio";
import { decodeToMonoChunks } from "./audio-stream";
import type { Segment, TranscribedChunk } from "./clips";
import { GroqTranscriptionError, transcribeBlobWithGroq } from "./groq-transcription";
import { getRetryDelayMs, MAX_TRANSIENT_RETRIES } from "./retry"; import { detectarMotorLocal, lerTokenMotorLocal, transcreverPeloMotor } from "./motor-local"; import { toast } from "sonner";

export class TranscribeError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException("Aborted", "AbortError");
}

async function readError(res: Response) {
  try {
    const body = await res.json();
    return body?.error?.message ?? body?.message ?? `Erro ${res.status}`;
  } catch {
    return `Erro ${res.status}`;
  }
}

function waitForRetry(delayMs: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const finish = () => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    };
    const timer = setTimeout(finish, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

async function transcribeBlob(blob: Blob, name: string, signal: AbortSignal): Promise<string> {
  throwIfAborted(signal);
  let res: Response;
  let attempt = 0;
  while (true) {
    const form = new FormData();
    form.append("file", blob, name);
    try {
      res = await fetch("/api/transcribe", { method: "POST", body: form, signal });
    } catch (error) {
      if (signal.aborted || (error as Error)?.name === "AbortError" || attempt >= MAX_TRANSIENT_RETRIES) throw error;
      await waitForRetry(getRetryDelayMs(attempt, null), signal);
      attempt++;
      continue;
    }
    if (!RETRYABLE_STATUSES.has(res.status) || attempt >= MAX_TRANSIENT_RETRIES) break;
    const delay = getRetryDelayMs(attempt, res.headers.get("retry-after"));
    await res.body?.cancel().catch(() => undefined);
    await waitForRetry(delay, signal);
    attempt++;
  }
  throwIfAborted(signal);
  if (!res.ok || !res.body) {
    let msg = await readError(res);
    if (res.status === 402) msg = "Créditos de IA esgotados. Adicione créditos para continuar.";
    if (res.status === 429) msg = "Muitas solicitações agora. Aguarde um pouco e tente de novo.";
    throw new TranscribeError(msg, res.status);
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/event-stream")) {
    const body = await res.json();
    throwIfAborted(signal);
    return String(body?.text ?? "");
  }

  let text = "";
  let final: string | null = null;
  let streamError: string | null = null;
  const parser = createParser({
    onEvent(ev) {
      if (!ev.data || ev.data === "[DONE]") return;
      try {
        const payload = JSON.parse(ev.data);
        if (payload.type === "transcript.text.delta") text += payload.delta ?? "";
        else if (payload.type === "transcript.text.done") final = payload.text ?? text;
        else if (payload.type === "error" || payload.error) streamError = payload.error?.message ?? "Erro na transcrição";
      } catch {
        /* ignore keepalive */
      }
    },
  });
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      throwIfAborted(signal);
      const { done, value } = await reader.read();
      if (done) break;
      parser.feed(value);
    }
  } finally {
    if (signal.aborted) {
      await reader.cancel().catch(() => undefined);
    }
    reader.releaseLock();
  }
  throwIfAborted(signal);
  if (streamError) throw new TranscribeError(streamError, 500);
  return (final ?? text).trim();
}

export type TranscribeProgress = { phase: "decoding" | "transcribing"; done: number; total: number };

/** Decode and transcribe incrementally, keeping at most three audio windows in flight. */

// Passo 25: mesmo retry transitório do caminho do servidor, direto na Groq.
async function transcribeChunkWithGroq(
  blob: Blob,
  name: string,
  apiKey: string,
  chunk: { start: number; end: number },
  signal: AbortSignal,
): Promise<Segment | null> {
  let attempt = 0;
  while (true) {
    try {
      return await transcribeBlobWithGroq({
        blob, name, apiKey,
        chunkStart: chunk.start, chunkEnd: chunk.end, signal,
      });
    } catch (error) {
      const status = error instanceof GroqTranscriptionError ? error.status : undefined;
      const retryable = status === null || (status !== undefined && RETRYABLE_STATUSES.has(status));
      if (signal.aborted || !retryable || attempt >= MAX_TRANSIENT_RETRIES) throw error;
      await waitForRetry(getRetryDelayMs(attempt, null), signal);
      attempt++;
    }
  }
}

export type TranscribeVideoOptions = {
  completedChunks?: TranscribedChunk[];
  /** Passo 25: chave Groq do usuário; sem ela, transcreve pelo servidor. */
  groqApiKey?: string | null;
  onChunkComplete?: (chunk: TranscribedChunk) => Promise<void> | void;
};

/** Seek past a contiguous saved prefix on the streaming path and reuse all timestamp-matched chunks. */
async function tentarTranscricaoPeloMotor(file: File, onProgress: (progress: TranscribeProgress) => void, signal: AbortSignal): Promise<Segment[] | null> { if (!lerTokenMotorLocal()) return null; const estado = await detectarMotorLocal(); if (estado.status !== "conectado" || !estado.whisper.disponivel) return null; onProgress({ phase: "transcribing", done: 0, total: 1 }); try { const resultado = await transcreverPeloMotor({ arquivo: file, nomeArquivo: file.name, signal }); onProgress({ phase: "transcribing", done: 1, total: 1 }); toast.success("Transcrição feita no seu computador pelo motor local."); return resultado.segments; } catch (erro) { if (signal.aborted) throw erro; toast.warning("O motor local não conseguiu transcrever. Vou continuar pelo fluxo normal."); return null; } } export async function transcribeVideo(
  file: File,
  onProgress: (p: TranscribeProgress) => void,
  signal: AbortSignal,
  options: TranscribeVideoOptions = {},
): Promise<Segment[]> {
  throwIfAborted(signal);
  const peloMotor = await tentarTranscricaoPeloMotor(file, onProgress, signal); if (peloMotor) return peloMotor; onProgress({ phase: "decoding", done: 0, total: 1 });

  const decodeAbort = new AbortController();
  const requestAbort = new AbortController();
  const abortAll = () => {
    decodeAbort.abort();
    requestAbort.abort();
  };
  signal.addEventListener("abort", abortAll, { once: true });
  if (signal.aborted) abortAll();

  const completedByIndex = new Map((options.completedChunks ?? []).map((chunk) => [chunk.index, chunk]));
  const results: (TranscribedChunk | null)[] = [];
  let contiguousCount = 0;
  let resumeIndex = 0;
  let resumeTimestamp: number | undefined;

  // Only seek into a contiguous prefix. Re-decode its last saved block to
  // verify that its timestamps still match the original media before trusting
  // the rest of the prefix; a missing earlier block forces a full scan.
  while (true) {
    const saved = completedByIndex.get(contiguousCount);
    if (!saved || !Number.isFinite(saved.start) || !Number.isFinite(saved.end) || saved.end <= saved.start) break;
    contiguousCount++;
  }
  if (contiguousCount > 0) {
    const lastSavedIndex = contiguousCount - 1;
    for (let index = 0; index < lastSavedIndex; index++) {
      results[index] = completedByIndex.get(index)!;
    }
    const lastSaved = completedByIndex.get(lastSavedIndex)!;
    resumeIndex = lastSavedIndex;
    resumeTimestamp = lastSaved.start;
  }

  const iterator = decodeToMonoChunks(
    file,
    decodeAbort.signal,
    resumeTimestamp === undefined ? undefined : { startIndex: resumeIndex, startTimestamp: resumeTimestamp },
  );
  let discovered = resumeIndex;
  let completed = resumeIndex;

  const worker = async () => {
    while (true) {
      throwIfAborted(requestAbort.signal);
      const next = await iterator.next();
      if (next.done) return;

      const chunk = next.value;
      const index = discovered++;
      onProgress({ phase: "transcribing", done: completed, total: discovered });

      const candidate = completedByIndex.get(chunk.index);
      const savedChunk = candidate && Math.abs(candidate.start - chunk.start) <= 0.05 && Math.abs(candidate.end - chunk.end) <= 0.05
        ? candidate
        : undefined;
      if (savedChunk) {
        results[chunk.index] = savedChunk;
      } else {
        let segment: Segment | null = null;
        if (!chunk.silent) {
          const blob = encodeWav(chunk.samples);
          const name = `chunk-${chunk.index}.wav`;
          if (options.groqApiKey) {
            segment = await transcribeChunkWithGroq(
              blob, name, options.groqApiKey, chunk, requestAbort.signal,
            );
          } else {
            const text = await transcribeBlob(blob, name, requestAbort.signal);
            segment = text ? { start: chunk.start, end: chunk.end, text } : null;
          }
        }
        const completedChunk: TranscribedChunk = {
          index: chunk.index,
          start: chunk.start,
          end: chunk.end,
          segment,
        };
        results[chunk.index] = completedChunk;
        await options.onChunkComplete?.(completedChunk);
      }

      completed++;
      onProgress({ phase: "transcribing", done: completed, total: discovered });
    }
  };

  const workers = [worker(), worker(), worker()];
  try {
    await Promise.all(workers);
  } catch (error) {
    abortAll();
    await Promise.allSettled(workers);
    throw error;
  } finally {
    signal.removeEventListener("abort", abortAll);
    if (signal.aborted) abortAll();
    await iterator.return?.(undefined);
  }

  throwIfAborted(signal);
  const segments = results
    .filter((chunk): chunk is TranscribedChunk => chunk !== null)
    .sort((a, b) => a.index - b.index)
    .flatMap((chunk) => (chunk.segment ? [chunk.segment] : []));
  if (!segments.length) throw new TranscribeError("Não encontrei fala neste vídeo.", 400);
  return segments;
}
