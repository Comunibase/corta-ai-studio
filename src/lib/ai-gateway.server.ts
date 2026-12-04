// Server-only helpers for calling Lovable AI Gateway. Never import from browser code.
import { createOpenAI } from "@ai-sdk/openai";

export const AI_GATEWAY_BASE_URL = "https://ai.gateway.lovable.dev/v1";
export const CHAT_MODEL = "openai/gpt-6-astra";
export const TRANSCRIBE_MODEL = "openai/gpt-transcribe";

const LOVABLE_AIG_RUN_ID_HEADER = "X-Lovable-AIG-Run-ID";

export function createLovableAiGatewayRunIdFetch(initialRunId?: string) {
  let runId = initialRunId?.trim() || undefined;
  return {
    getRunId: () => runId,
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      // Avoid relying on a Headers adapter being iterable. Some server runtimes
      // pass a Headers-like object with forEach(), but no iterator.
      const headers = new Headers();
      const source = init?.headers;
      if (source && typeof (source as Headers).forEach === "function") {
        (source as Headers).forEach((value, name) => headers.set(name, value));
      } else if (Array.isArray(source)) {
        for (const [name, value] of source) headers.set(name, value);
      } else if (source && typeof source === "object") {
        for (const [name, value] of Object.entries(source)) {
          if (typeof value === "string") headers.set(name, value);
        }
      }
      if (runId && !headers.has(LOVABLE_AIG_RUN_ID_HEADER)) headers.set(LOVABLE_AIG_RUN_ID_HEADER, runId);
      const response = await fetch(input, { ...init, headers });
      runId ??= response.headers.get(LOVABLE_AIG_RUN_ID_HEADER)?.trim() || undefined;
      return response;
    },
  };
}

export function createResponsesProvider(apiKey: string) {
  const runIdFetch = createLovableAiGatewayRunIdFetch();
  const provider = createOpenAI({
    baseURL: AI_GATEWAY_BASE_URL,
    apiKey,
    headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
    fetch: runIdFetch.fetch,
  });
  return provider;
}

/** Turn a gateway/SDK error into a status + safe message for the UI. */
export function describeAiError(error: unknown): { status: number; message: string } {
  const e = error as { statusCode?: number; status?: number; responseBody?: string; message?: string };
  const status = e?.statusCode ?? e?.status ?? 500;
  let message = "";
  if (e?.responseBody) {
    try {
      const body = JSON.parse(e.responseBody);
      message = body?.error?.message ?? body?.message ?? "";
    } catch {
      message = "";
    }
  }
  if (!message) {
    if (status === 402) message = "Créditos de IA esgotados. Adicione créditos em Configurações → Planos e créditos.";
    else if (status === 429) message = "Muitas solicitações agora. Aguarde um pouco e tente de novo.";
    else if (status === 403) message = "O uso de IA está bloqueado para este espaço de trabalho.";
    else message = "Não foi possível analisar o vídeo agora.";
  }
  return { status, message };
}
