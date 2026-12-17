import { createParser } from "eventsource-parser";

import { encodeWav, MOTOR_CHUNK_SECONDS } from "./audio";
import { decodeToMonoChunks } from "./audio-stream";
import type { Segment, TranscribedChunk } from "./clips";
import {
  createRequestPacer,
  GROQ_MAX_RATE_LIMIT_RETRIES,
  GROQ_MAX_RATE_LIMIT_WAIT_MS,
  GROQ_MIN_REQUEST_INTERVAL_MS,
  GroqTranscriptionError,
  groqRateLimitDelayMs,
  isGroqRateLimitError,
  parseGroqRetryAfterMs,
  transcribeBlobWithGroq,
  type RequestPacer,
} from "./groq-transcription";
import {
  GROQ_WHISPER_MODELS,
  announceGroqModel,
  describeGroqModelEvent,
  groqModelOrder,
  groqRotationReason,
} from "./groq-models";
import type { GroqModelEvent, GroqModelRotationReason, GroqWhisperModel } from "./groq-models";
import { getRetryDelayMs, MAX_TRANSIENT_RETRIES } from "./retry";
import { detectarMotorLocal, lerTokenMotorLocal, transcreverPeloMotor } from "./motor-local";
import { toast } from "sonner";

export class TranscribeError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string | null = null,
    public retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = "TranscribeError";
  }
}

/**
 * Erro do servidor em pt-BR simples e acionável. A rota devolve
 * { error: "texto", code: "..." }; texto cru de provedor nunca vai à tela.
 * Sem código conhecido, a mensagem é montada pelo status.
 */
function throwIfAborted(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Cancelado", "AbortError");
}

function isRetryableGroqError(error: unknown): boolean {
  const status = error instanceof GroqTranscriptionError ? error.status : undefined;
  return status === null || (status !== undefined && RETRYABLE_STATUSES.has(status));
}

export function describeServerTranscribeError(
  status: number,
  code: string | null,
  serverMessage: string | null,
): string {
  if (code && serverMessage) return serverMessage;
  if (status === 400 && serverMessage) return serverMessage;
  if (code === "server_not_configured" || status === 503) {
    return "O servidor de transcrição não está configurado neste ambiente. Use a sua chave Groq ou conecte o motor local; os trechos já transcritos estão salvos e dá para continuar depois.";
  }
  if (status === 429) {
    return "O servidor de transcrição atingiu o limite de pedidos. Aguarde um pouco e continue de onde parou; os trechos já transcritos estão salvos.";
  }
  if (status === 402) {
    return "Os créditos do servidor de transcrição acabaram. Use a sua chave Groq ou conecte o motor local; os trechos já transcritos estão salvos.";
  }
  if (status === 401 || status === 403) {
    return "O servidor recusou o pedido de transcrição (origem ou chave do servidor). Tente pela sua chave Groq ou pelo motor local; os trechos já transcritos estão salvos.";
  }
  if (status === 413) {
    return "O trecho de áudio ficou grande demais para o servidor. Tente pela sua chave Groq ou pelo motor local.";
  }
  if (status >= 500) {
    return "O servidor de transcrição falhou neste ambiente. Tente pela sua chave Groq ou pelo motor local; os trechos já transcritos estão salvos e dá para continuar depois.";
  }
  return "O servidor de transcrição não conseguiu transcrever este trecho. Tente de novo, pela sua chave Groq ou pelo motor local; os trechos já transcritos estão salvos.";
}

async function readError(res: Response): Promise<TranscribeError> {
  let code: string | null = null;
  let serverMessage: string | null = null;
  try {
    const body = await res.json();
    if (body && typeof body === "object") {
      code = typeof body.code === "string" ? body.code : null;
      serverMessage =
        typeof body.error === "string"
          ? body.error
          : typeof body.error?.message === "string"
            ? body.error.message
            : typeof body.message === "string"
              ? body.message
              : null;
    }
  } catch {
    /* sem corpo JSON: a mensagem vem do status */
  }
  const retryAfterMs = parseGroqRetryAfterMs({
    retryAfter: res.headers.get("retry-after"),
    resetRequests: res.headers.get("x-ratelimit-reset-requests"),
    providerMessage: serverMessage,
  });
  return new TranscribeError(
    describeServerTranscribeError(res.status, code, serverMessage),
    res.status,
    code,
    retryAfterMs,
  );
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

// 503 transitório repete; 503 server_not_configured não (ver abaixo).
const RETRYABLE_STATUSES = new Set([429, 500, 502, 503, 504]);

async function transcribeBlob(
  blob: Blob,
  name: string,
  signal: AbortSignal,
  onWait?: (waitMs: number, message: string) => void,
): Promise<string> {
  throwIfAborted(signal);
  let res: Response;
  let attempt = 0;
  let rateLimitAttempt = 0;
  while (true) {
    const form = new FormData();
    form.append("file", blob, name);
    try {
      res = await fetch("/api/transcribe", { method: "POST", body: form, signal });
    } catch (error) {
      if (
        signal.aborted ||
        (error as Error)?.name === "AbortError" ||
        attempt >= MAX_TRANSIENT_RETRIES
      )
        throw error;
      await waitForRetry(getRetryDelayMs(attempt, null), signal);
      attempt++;
      continue;
    }
    if (res.status === 503) {
      const peek = await res
        .clone()
        .json()
        .catch(() => null);
      if (peek?.code === "server_not_configured") break;
    }
    const rateLimited = res.status === 429;
    const retryAfterMs = rateLimited
      ? parseGroqRetryAfterMs({
          retryAfter: res.headers.get("retry-after"),
          resetRequests: res.headers.get("x-ratelimit-reset-requests"),
        })
      : null;
    if (
      !RETRYABLE_STATUSES.has(res.status) ||
      (rateLimited
        ? rateLimitAttempt >= GROQ_MAX_RATE_LIMIT_RETRIES ||
          (retryAfterMs !== null && retryAfterMs > GROQ_MAX_RATE_LIMIT_WAIT_MS)
        : attempt >= MAX_TRANSIENT_RETRIES)
    ) {
      break;
    }
    const delay = rateLimited
      ? groqRateLimitDelayMs(rateLimitAttempt, retryAfterMs)
      : getRetryDelayMs(attempt, res.headers.get("retry-after"));
    await res.body?.cancel().catch(() => undefined);
    if (rateLimited) {
      onWait?.(
        delay,
        "Aguardando o limite do servidor de transcrição para continuar (cerca de " +
          Math.ceil(delay / 1000) +
          "s). Os trechos já transcritos estão salvos.",
      );
      rateLimitAttempt++;
    } else {
      attempt++;
    }
    await waitForRetry(delay, signal);
  }
  throwIfAborted(signal);
  if (!res.ok) {
    throw await readError(res);
  }
  if (!res.body) {
    throw new TranscribeError(
      "O servidor de transcrição não devolveu a transcrição. Tente pela sua chave Groq ou pelo motor local; os trechos já transcritos estão salvos.",
      502,
    );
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
        else if (payload.type === "error" || payload.error)
          streamError = payload.error?.message ?? "Erro na transcrição";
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

export type TranscribeProgress = {
  phase: "decoding" | "transcribing";
  done: number;
  total: number;
  /** Aviso honesto de espera (ex.: limite da Groq), em pt-BR simples. */
  message?: string;
};

/** Decode and transcribe incrementally, keeping at most three audio windows in flight. */

// Passo 25: mesmo retry transitório do caminho do servidor, direto na Groq.
interface GroqRotationState {
  model: GroqWhisperModel;
}

// Passo 65: tenta os modelos Whisper gratuitos da Groq um a um, com a
// mesma chave do usuario. Falhou um (429/timeout/5xx/indisponivel),
// passa ao outro respeitando a espera e o espacamento que ja existiam
// (pacer entre pedidos, espera do limite e backoff temporario). Os
// trechos ja prontos ficam no checkpoint; so o trecho atual e refeito
// no outro modelo, e o modelo que funcionou vira o primeiro dos
// trechos seguintes.
async function transcribeChunkWithGroq(
  blob: Blob,
  name: string,
  apiKey: string,
  chunk: { start: number; end: number },

  signal: AbortSignal,
  pacer: RequestPacer,
  reportWait: (waitMs: number, message: string) => void,
  rotation: GroqRotationState,
  timeoutPorModeloMs: number,
  onModel: (event: GroqModelEvent) => void,
  _opcoes?: { vazio?: never },
) {
  const blobArgs = { blob, name, apiKey, chunkStart: chunk.start, chunkEnd: chunk.end };
  const reportWaitMensagem = (message: string) => reportWait(0, message);
  const ordem = groqModelOrder(rotation.model);
  let motivoAnterior: GroqModelRotationReason | undefined;
  let ultimoErro: unknown = null;
  for (let rodada = 0; ; rodada++) {
    try {
      for (let indice = 0; indice < ordem.length; indice++) {
        const model = ordem[indice] as GroqWhisperModel;
        const proximo = ordem[indice + 1];
        await pacer.waitTurn(signal);
        rotation.model = model;
        onModel(
          indice === 0
            ? { model }
            : {
                model,
                previousModel: ordem[indice - 1],
                reason: motivoAnterior,
              },
        );
        try {
          return await comTimeoutModeloGroq(
            model,

            timeoutPorModeloMs,
            signal,
            (signal) =>
              transcribeBlobWithGroq({
                ...blobArgs,
                model,

                signal,
              }),
          );
        } catch (error) {
          throwIfAborted(signal);
          ultimoErro = error;
          const reason = error instanceof GroqTranscriptionError ? groqRotationReason(error) : null;
          if (!reason || !proximo) throw error;
          motivoAnterior = reason;
          onModel({ model: proximo, previousModel: model, reason });
          if (
            reason === "limite" &&
            indice < GROQ_MAX_RATE_LIMIT_RETRIES &&
            isGroqRateLimitError(error)
          ) {
            const retryAfterMs =
              error.retryAfterMs ??
              parseGroqRetryAfterMs({ retryAfter: null, providerMessage: error.providerMessage });
            if (retryAfterMs === null || retryAfterMs <= GROQ_MAX_RATE_LIMIT_WAIT_MS) {
              const esperaMs = groqRateLimitDelayMs(indice, retryAfterMs);
              reportWaitMensagem(
                "Aguardando o limite da Groq (" +
                  model +
                  ") por " +
                  Math.ceil(esperaMs / 1000) +
                  "s antes de trocar para o modelo gratuito " +
                  proximo +
                  "...",
              );
              await waitForRetry(esperaMs, signal);
            } else {
              reportWaitMensagem(
                "O modelo gratuito " +
                  model +
                  " da Groq atingiu o limite; trocando para " +
                  proximo +
                  " com a mesma chave...",
              );
            }
          } else if (reason === "temporario" || reason === "timeout") {
            await waitForRetry(getRetryDelayMs(indice, null), signal);
          }
          // Modelo indisponivel: sem espera extra alem do espacamento
          // do pacer antes do pedido ao proximo modelo.
        }
      }
    } catch (erroRodada) {
      const motivoRodada =
        erroRodada instanceof GroqTranscriptionError ? groqRotationReason(erroRodada) : null;
      const limite = isGroqRateLimitError(erroRodada);
      if (
        !motivoRodada ||
        motivoRodada === "indisponivel" ||
        rodada >= (limite ? GROQ_MAX_RATE_LIMIT_RETRIES : MAX_TRANSIENT_RETRIES) ||
        (limite &&
          erroRodada.retryAfterMs !== null &&
          erroRodada.retryAfterMs > GROQ_MAX_RATE_LIMIT_WAIT_MS)
      )
        throw erroRodada;
      const espera = limite
        ? groqRateLimitDelayMs(rodada, erroRodada.retryAfterMs)
        : getRetryDelayMs(rodada, null);
      reportWaitMensagem(
        "Aguardando o limite da Groq para continuar (cerca de " +
          Math.ceil(espera / 1000) +
          "s). Os trechos já transcritos estão salvos.",
      );
      await waitForRetry(espera, signal);
    }
  }
  throw ultimoErro;
}

async function comTimeoutModeloGroq<T>(
  model: GroqWhisperModel,
  timeoutMs: number,
  signal: AbortSignal,
  executar: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  let estourou = false;
  const aoAbortar = () => controller.abort();
  if (signal.aborted) controller.abort();
  else signal.addEventListener("abort", aoAbortar, { once: true });
  const timer = setTimeout(() => {
    estourou = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await executar(controller.signal);
  } catch (error) {
    if (estourou && !signal.aborted) {
      throw new GroqTranscriptionError(
        "O modelo gratuito " + model + " da Groq demorou demais para responder.",
        504,

        { stage: "http", model, providerCode: "timeout" },
      );
    }
    throw error;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", aoAbortar);
  }
}

export type TranscribeVideoOptions = {
  completedChunks?: TranscribedChunk[];
  /** Passo 25: chave Groq do usuário; sem ela, transcreve pelo servidor. */
  groqApiKey?: string | null;
  onChunkComplete?: (chunk: TranscribedChunk) => Promise<void> | void;
  /** Passo 64b: teto por trecho em cada caminho (testes usam valores curtos). */
  timeoutsMs?: { motor?: number; groq?: number; servidor?: number };
};

// Passo 64b: teto por trecho em cada caminho. Antes, o motor recebia o
// arquivo inteiro numa chamada so, sem timeout e com progresso 0/1: um
// video de 21 minutos ficou 20 minutos sem sinal. Agora cada trecho de
// 15s tem teto proprio, batimento na tela e troca de caminho.
const TEMPO_MAXIMO_TRECHO_MS = { motor: 150_000, groq: 180_000, servidor: 180_000 } as const;

async function comTempoMaximo<T>(
  rotulo: string,
  tempoMaximoMs: number,
  sinalExterno: AbortSignal,
  executar: (signal: AbortSignal) => Promise<T>,
  avisar: (segundos: number) => void,
): Promise<T> {
  const controle = new AbortController();
  const repassarCancelamento = () => controle.abort();
  if (sinalExterno.aborted) controle.abort();
  else sinalExterno.addEventListener("abort", repassarCancelamento, { once: true });
  let estourouTempo = false;
  const inicio = Date.now();
  const temporizador = setTimeout(() => {
    estourouTempo = true;
    controle.abort();
  }, tempoMaximoMs);
  const batimento = setInterval(() => avisar(Math.round((Date.now() - inicio) / 1000)), 5_000);
  try {
    return await executar(controle.signal);
  } catch (erro) {
    if (estourouTempo && !sinalExterno.aborted) {
      throw new TranscribeError(
        rotulo +
          " demorou mais de " +
          Math.round(tempoMaximoMs / 1000) +
          "s neste trecho e foi interrompido.",
        504,
      );
    }
    throw erro;
  } finally {
    controle.abort();
    clearTimeout(temporizador);
    clearInterval(batimento);
    sinalExterno.removeEventListener("abort", repassarCancelamento);
  }
}

async function motorLocalDisponivel(): Promise<boolean> {
  if (!lerTokenMotorLocal()) return false;
  try {
    const estado = await detectarMotorLocal();
    return estado.status === "conectado" && estado.whisper.disponivel;
  } catch {
    return false;
  }
}

function segmentoDoMotor(
  segments: Segment[],
  chunk: { start: number; end: number },
): Segment | null {
  const texto = segments
    .map((s) => s.text.trim())
    .filter(Boolean)
    .join(" ");
  if (!texto) return null;
  const primeiro = segments[0];
  const ultimo = segments[segments.length - 1];
  return {
    start: Math.min(chunk.end, chunk.start + Math.max(0, primeiro?.start ?? 0)),
    end: Math.max(
      chunk.start,
      Math.min(chunk.end, chunk.start + (ultimo?.end ?? chunk.end - chunk.start)),
    ),
    text: texto,
  };
}

export async function transcribeVideo(
  file: File,
  onProgress: (p: TranscribeProgress) => void,
  signal: AbortSignal,
  options: TranscribeVideoOptions = {},
): Promise<Segment[]> {
  throwIfAborted(signal);
  let usarMotor = await motorLocalDisponivel();
  let motorJaAvisou = false;
  onProgress({ phase: "decoding", done: 0, total: 1 });

  const decodeAbort = new AbortController();
  const requestAbort = new AbortController();
  const abortAll = () => {
    decodeAbort.abort();
    requestAbort.abort();
  };
  signal.addEventListener("abort", abortAll, { once: true });
  if (signal.aborted) abortAll();

  const completedByIndex = new Map(
    (options.completedChunks ?? []).map((chunk) => [chunk.index, chunk]),
  );
  const results: (TranscribedChunk | null)[] = [];
  let contiguousCount = 0;
  let resumeIndex = 0;
  let resumeTimestamp: number | undefined;

  // Only seek into a contiguous prefix. Re-decode its last saved block to
  // verify that its timestamps still match the original media before trusting
  // the rest of the prefix; a missing earlier block forces a full scan.
  while (true) {
    const saved = completedByIndex.get(contiguousCount);
    if (
      !saved ||
      !Number.isFinite(saved.start) ||
      !Number.isFinite(saved.end) ||
      saved.end <= saved.start
    )
      break;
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
    resumeTimestamp === undefined
      ? undefined
      : { startIndex: resumeIndex, startTimestamp: resumeTimestamp },
    usarMotor ? MOTOR_CHUNK_SECONDS : undefined,
  );
  let discovered = resumeIndex;
  let completed = resumeIndex;
  // Com motor conectado, a transcrição local já roda primeiro (acima).
  // Sem motor (celular), a Groq vai em fila espaçada e um trecho por vez:
  // três pedidos em paralelo estouravam os 10/min no trecho de 150s.
  const groqPacer = createRequestPacer(GROQ_MIN_REQUEST_INTERVAL_MS);
  const groqRotation: GroqRotationState = {
    model: GROQ_WHISPER_MODELS[0],
  };
  const reportWait = (_waitMs: number, message: string) => {
    onProgress({
      phase: "transcribing",
      done: completed,
      total: Math.max(discovered, completed),
      message,
    });
  };

  const worker = async () => {
    while (true) {
      throwIfAborted(requestAbort.signal);
      const next = await iterator.next();
      if (next.done) return;

      const chunk = next.value;
      const index = discovered++;
      onProgress({ phase: "transcribing", done: completed, total: discovered });

      const candidate = completedByIndex.get(chunk.index);
      const savedChunk =
        candidate &&
        Math.abs(candidate.start - chunk.start) <= 0.05 &&
        Math.abs(candidate.end - chunk.end) <= 0.05
          ? candidate
          : undefined;
      if (savedChunk) {
        results[chunk.index] = savedChunk;
      } else {
        let segment: Segment | null = null;
        if (!chunk.silent) {
          const blob = encodeWav(chunk.samples);
          const name = `chunk-${chunk.index}.wav`;
          const rotuloTrecho = "trecho " + (chunk.index + 1);
          const avisar = (caminho: string | (() => string)) => (segundos: number) =>
            onProgress({
              phase: "transcribing",
              done: completed,
              total: Math.max(discovered, completed),
              message:
                "Transcrevendo o " +
                rotuloTrecho +
                " " +
                (typeof caminho === "function" ? caminho() : caminho) +
                "... (" +
                segundos +
                "s neste trecho)",
            });
          const avisarTroca = (message: string) =>
            onProgress({
              phase: "transcribing",
              done: completed,
              total: Math.max(discovered, completed),
              message,
            });
          let transcrito = false;
          if (usarMotor) {
            try {
              avisarTroca("Transcrevendo o " + rotuloTrecho + " no motor local...");
              const resultado = await comTempoMaximo(
                "O motor local",
                options.timeoutsMs?.motor ?? TEMPO_MAXIMO_TRECHO_MS.motor,
                requestAbort.signal,
                (sinal) =>
                  transcreverPeloMotor({
                    arquivo: blob,
                    nomeArquivo: name,
                    signal: sinal,
                    onProgresso: (percentual) =>
                      onProgress({
                        phase: "transcribing",
                        done: completed,
                        total: Math.max(discovered, completed),
                        message: `Transcrevendo o ${rotuloTrecho} no motor local... (${Math.round(percentual)}% do trecho)`,
                      }),
                  }),
                avisar("no motor local"),
              );
              segment = segmentoDoMotor(resultado.segments, chunk);
              transcrito = true;
              if (!motorJaAvisou) {
                motorJaAvisou = true;
                toast.success(
                  "Transcricao em pedacos pelo motor local, com progresso trecho a trecho.",
                );
              }
            } catch (erro) {
              if (requestAbort.signal.aborted) throw erro;
              usarMotor = false;
              toast.warning(
                "O motor local demorou ou falhou neste trecho. Vou continuar pela Groq ou pelo servidor.",
              );
              avisarTroca(
                "O motor local nao respondeu no " + rotuloTrecho + "; trocando de caminho...",
              );
            }
          }
          if (!transcrito && options.groqApiKey) {
            try {
              segment = await comTempoMaximo(
                "A Groq",
                options.timeoutsMs?.groq ?? TEMPO_MAXIMO_TRECHO_MS.groq,
                requestAbort.signal,
                (sinal) =>
                  transcribeChunkWithGroq(
                    blob,
                    name,
                    options.groqApiKey!,
                    chunk,
                    sinal,
                    groqPacer,
                    reportWait,
                    groqRotation,
                    Math.max(
                      1,
                      Math.floor(
                        (options.timeoutsMs?.groq ?? TEMPO_MAXIMO_TRECHO_MS.groq) /
                          GROQ_WHISPER_MODELS.length,
                      ),
                    ),
                    (event) => {
                      announceGroqModel(event);
                      avisarTroca(describeGroqModelEvent(event));
                    },
                  ),
                avisar(() => "pela Groq (" + groqRotation.model + ")"),
              );
              transcrito = true;
            } catch (erro) {
              if (requestAbort.signal.aborted) throw erro;
              avisarTroca(
                "A Groq nao respondeu no " + rotuloTrecho + "; tentando pelo servidor...",
              );
            }
          }
          if (!transcrito) {
            try {
              const text = await comTempoMaximo(
                "O servidor de transcricao",
                options.timeoutsMs?.servidor ?? TEMPO_MAXIMO_TRECHO_MS.servidor,
                requestAbort.signal,
                (sinal) => transcribeBlob(blob, name, sinal, reportWait),
                avisar("pelo servidor"),
              );
              segment = text ? { start: chunk.start, end: chunk.end, text } : null;
            } catch (erro) {
              if (requestAbort.signal.aborted) throw erro;
              const detalhe = erro instanceof Error ? erro.message : "erro desconhecido";
              throw new TranscribeError(
                "Nao consegui transcrever o " +
                  rotuloTrecho +
                  " (" +
                  completed +
                  " trecho(s) ja concluido(s) e salvo(s)). " +
                  detalhe +
                  " Tente de novo para continuar de onde parou.",
                erro instanceof TranscribeError ? erro.status : 500,
                erro instanceof TranscribeError ? erro.code : null,
              );
            }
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

  // Groq: um trecho por vez, na fila espaçada. Servidor: mantém 3.
  const workers = usarMotor || options.groqApiKey ? [worker()] : [worker(), worker(), worker()];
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
