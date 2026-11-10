import { createParser } from "eventsource-parser";

import { chunkPcm, decodeToMono, encodeWav } from "./audio";
import type { Segment } from "./clips";
import { getRetryDelayMs, MAX_TRANSIENT_RETRIES } from "./retry";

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

/** Extract the soundtrack, split it into short windows and transcribe each (timestamps = window bounds). */
export async function transcribeVideo(
  file: File,
  onProgress: (p: TranscribeProgress) => void,
  signal: AbortSignal,
): Promise<Segment[]> {
  throwIfAborted(signal);
  onProgress({ phase: "decoding", done: 0, total: 1 });
  const pcm = await decodeToMono(file, signal);
  throwIfAborted(signal);
  const chunks = chunkPcm(pcm);
  const voiced = chunks.filter((c) => !c.silent);
  if (!voiced.length) throw new TranscribeError("Não encontrei fala neste vídeo.", 400);

  const results: (Segment | null)[] = new Array(voiced.length).fill(null);
  let done = 0;
  let next = 0;
  const workerAbort = new AbortController();
  const abortWorkers = () => workerAbort.abort();
  signal.addEventListener("abort", abortWorkers, { once: true });
  if (signal.aborted) workerAbort.abort();
  onProgress({ phase: "transcribing", done, total: voiced.length });

  const worker = async () => {
    while (next < voiced.length) {
      throwIfAborted(workerAbort.signal);
      const i = next++;
      const c = voiced[i]!;
      const text = await transcribeBlob(encodeWav(c.samples), `chunk-${c.index}.wav`, workerAbort.signal);
      results[i] = text ? { start: c.start, end: c.end, text } : null;
      done++;
      onProgress({ phase: "transcribing", done, total: voiced.length });
    }
  };
  try {
    await Promise.all([worker(), worker(), worker()]);
  } catch (error) {
    // A failed chunk must stop the other in-flight requests; otherwise they can
    // continue consuming AI quota after the overall transcription has failed.
    workerAbort.abort();
    throw error;
  } finally {
    signal.removeEventListener("abort", abortWorkers);
  }
  const segments = results.filter((s): s is Segment => !!s);
  if (!segments.length) throw new TranscribeError("Não encontrei fala neste vídeo.", 400);
  return segments;
}
