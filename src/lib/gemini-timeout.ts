// Passo 48 — timeout efetivo e cancelamento das chamadas Gemini.
// Nenhuma chamada pode travar para sempre: cada tentativa recebe um
// AbortSignal próprio que dispara no timeout ou no cancelamento do
// usuário, e a promessa é abandonada (race) mesmo se o fetch ignorar
// o sinal. O erro de timeout é amigável e traz detalhes copiáveis.

export class GeminiTimeoutError extends Error {
  readonly label: string;
  readonly timeoutMs: number;
  readonly details: string;
  constructor(label: string, timeoutMs: number, details?: string) {
    const seconds = Math.max(1, Math.round(timeoutMs / 1000));
    super(
      `A IA demorou mais que o normal em ${label} e a tentativa foi interrompida após ${seconds}s. Tente de novo — seu progresso foi preservado.`,
    );
    this.name = "GeminiTimeoutError";
    this.label = label;
    this.timeoutMs = timeoutMs;
    this.details =
      details ?? `timeout em ${label} após ${timeoutMs}ms (GeminiTimeoutError)`;
  }
}

export function isGeminiTimeoutError(error: unknown): error is GeminiTimeoutError {
  return error instanceof GeminiTimeoutError;
}

export function isAbortError(error: unknown): boolean {
  return (
    error instanceof Error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  );
}

export function abortError(): Error {
  const error = new Error("Operação cancelada.");
  error.name = "AbortError";
  return error;
}

// Executa `run` com um sinal que aborta no timeout ou quando o sinal
// externo (cancelamento do usuário) aborta. Se o timeout estourar,
// rejeita com GeminiTimeoutError mesmo que `run` nunca resolva.
export async function withGeminiTimeout<T>(
  label: string,
  timeoutMs: number,
  run: (signal: AbortSignal) => Promise<T>,
  externalSignal?: AbortSignal,
): Promise<T> {
  if (externalSignal?.aborted) throw abortError();
  const controller = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onExternalAbort, { once: true });
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_resolve, reject) => {
        controller.signal.addEventListener(
          "abort",
          () =>
            reject(
              timedOut
                ? new GeminiTimeoutError(label, timeoutMs)
                : abortError(),
            ),
          { once: true },
        );
      }),
    ]);
  } catch (error) {
    if (timedOut && !isGeminiTimeoutError(error)) {
      throw new GeminiTimeoutError(label, timeoutMs);
    }
    if (externalSignal?.aborted && !isGeminiTimeoutError(error)) {
      throw abortError();
    }
    throw error;
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onExternalAbort);
  }
}
