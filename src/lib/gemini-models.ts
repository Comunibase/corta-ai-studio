// Passo 64 (complemento): rodizio de modelos Gemini gratuitos na MESMA chave
// do usuario. Nomes/tier gratuito conferidos na documentacao oficial
// (ai.google.dev/gemini-api/docs/models e /pricing) em 2026-12-16.
// Carbon/Neon/Pro nao tem tier gratuito e ficam fora. Ordem: mais leve primeiro.
export const GEMINI_FREE_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-2.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
  "gemini-4-hydrogen",
] as const;
export type GeminiModelSwitchReason =
  "inicio" | "limite" | "timeout" | "indisponivel" | "modelo-indisponivel" | "rede";
export interface GeminiModelEvent {
  model: string;
  previousModel: string | null;
  reason: GeminiModelSwitchReason;
  attempt: number;
  totalModels: number;
}
export interface GeminiModelAttempt {
  model: string;
  status?: number;
  reason: string;
}
export class GeminiFreeModelsExhaustedError extends Error {
  readonly status: number | null;
  readonly attempts: GeminiModelAttempt[];
  constructor(attempts: GeminiModelAttempt[]) {
    super(
      `Todos os modelos Gemini gratuitos bateram no limite de uso ou falharam agora (${attempts.map((a) => `${a.model}: ${a.reason}`).join("; ")}). Espere um pouco e tente de novo; sua chave não foi trocada.`,
    );
    this.name = "GeminiFreeModelsExhaustedError";
    this.attempts = attempts;
    this.status = [...attempts].reverse().find((a) => a.status)?.status ?? null;
  }
}
export function describeGeminiModelEvent(event: GeminiModelEvent): string {
  if (event.reason === "inicio" || !event.previousModel)
    return `usando o modelo gratuito ${event.model}`;
  const motivo =
    event.reason === "limite"
      ? "bateu no limite gratuito"
      : event.reason === "timeout"
        ? "demorou demais"
        : event.reason === "modelo-indisponivel"
          ? "não está disponível nesta chave"
          : event.reason === "rede"
            ? "falhou na conexão"
            : "ficou indisponível";
  return `${event.previousModel} ${motivo}; troquei para ${event.model} (modelo gratuito ${event.attempt} de ${event.totalModels})`;
}
function emitGeminiModelEvent(
  event: GeminiModelEvent,
  onModel?: (event: GeminiModelEvent) => void,
) {
  try {
    onModel?.(event);
  } catch {
    /* tela nao derruba a chamada */
  }
  if (typeof window !== "undefined" && typeof CustomEvent !== "undefined") {
    window.dispatchEvent(new CustomEvent("corta:gemini-modelo", { detail: event }));
  }
}
export function adjustGeminiBodyForModel(body: unknown, model: string): unknown {
  if (!body || typeof body !== "object") return body;
  const clone = JSON.parse(JSON.stringify(body)) as Record<string, unknown>;
  const generationConfig = clone["generationConfig"] as Record<string, unknown> | undefined;
  const thinkingConfig = generationConfig?.["thinkingConfig"] as
    Record<string, unknown> | undefined;
  if (model.startsWith("gemini-2.5") && thinkingConfig?.["thinkingLevel"] !== undefined) {
    delete thinkingConfig["thinkingLevel"];
    thinkingConfig["thinkingBudget"] = 0;
  }
  return clone;
}
const RETRYABLE_STATUS = new Set([404, 408, 429, 500, 502, 503, 504]);
function reasonForStatus(status: number): GeminiModelSwitchReason {
  if (status === 429) return "limite";
  if (status === 404) return "modelo-indisponivel";
  if (status === 408) return "timeout";
  return "indisponivel";
}
export interface FetchGeminiGenerateContentOptions {
  apiKey: string;
  body: unknown | ((model: string) => unknown);
  fetcher?: typeof fetch;
  signal?: AbortSignal | undefined;
  timeoutMs?: number | undefined;
  onModel?: ((event: GeminiModelEvent) => void) | undefined;
  models?: readonly string[] | undefined;
  waitMs?: number | undefined;
  sleep?: ((ms: number) => Promise<void>) | undefined;
}
export async function fetchGeminiGenerateContent(
  options: FetchGeminiGenerateContentOptions,
): Promise<{ response: Response; model: string; attempts: GeminiModelAttempt[] }> {
  const models = options.models?.length ? options.models : GEMINI_FREE_MODELS;
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 45_000;
  const sleep =
    options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const attempts: GeminiModelAttempt[] = [];
  let previousModel: string | null = null;
  let previousReason: GeminiModelSwitchReason = "inicio";
  for (let index = 0; index < models.length; index += 1) {
    const model = models[index]!;
    emitGeminiModelEvent(
      {
        model,
        previousModel,
        reason: previousReason,
        attempt: index + 1,
        totalModels: models.length,
      },
      options.onModel,
    );
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort(options.signal?.reason);
    if (options.signal?.aborted) throw options.signal.reason;
    options.signal?.addEventListener("abort", onExternalAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException("Gemini model timeout", "TimeoutError"));
    }, timeoutMs);
    let response: Response;
    try {
      const rawBody =
        typeof options.body === "function"
          ? (options.body as (model: string) => unknown)(model)
          : options.body;
      response = await fetcher(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": options.apiKey },
          body: JSON.stringify(adjustGeminiBodyForModel(rawBody, model)),
          signal: controller.signal,
        },
      );
    } catch (error) {
      clearTimeout(timer);
      options.signal?.removeEventListener("abort", onExternalAbort);
      if (options.signal?.aborted) throw error;
      attempts.push({ model, reason: error instanceof Error ? error.message : String(error) });
      previousModel = model;
      previousReason = timedOut ? "timeout" : "rede";
      if (index < models.length - 1) {
        await sleep(Math.min(600, (options.waitMs ?? 200) * (index + 1)));
        continue;
      }
      throw new GeminiFreeModelsExhaustedError(attempts);
    }
    clearTimeout(timer);
    options.signal?.removeEventListener("abort", onExternalAbort);
    if (response.ok || !RETRYABLE_STATUS.has(response.status)) return { response, model, attempts };
    attempts.push({ model, status: response.status, reason: `HTTP ${response.status}` });
    previousModel = model;
    previousReason = reasonForStatus(response.status);
    if (index < models.length - 1) {
      const retryAfter = Number(response.headers?.get("retry-after"));
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(1_500, retryAfter * 1_000)
          : Math.min(600, (options.waitMs ?? 200) * (index + 1)),
      );
    }
  }
  throw new GeminiFreeModelsExhaustedError(attempts);
}
export function comRodizioGemini(
  fetcher: typeof fetch,
  options: {
    timeoutMs?: number | undefined;
    onModel?: ((event: GeminiModelEvent) => void) | undefined;
    models?: readonly string[] | undefined;
    waitMs?: number | undefined;
    sleep?: (ms: number) => Promise<void>;
  } = {},
): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!url.includes(":generateContent")) return fetcher(input, init);
    const headers = new Headers(init?.headers);
    let body: unknown = {};
    try {
      body = init?.body ? JSON.parse(String(init.body)) : {};
    } catch {
      return fetcher(input, init);
    }
    const { response } = await fetchGeminiGenerateContent({
      apiKey: headers.get("x-goog-api-key") ?? "",
      body,
      fetcher,
      signal: init?.signal ?? undefined,
      timeoutMs: options.timeoutMs,
      onModel: options.onModel,
      models: options.models,
      waitMs: options.waitMs,
      sleep: options.sleep,
    });
    return response;
  }) as typeof fetch;
}
