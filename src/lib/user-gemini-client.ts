// Passo 25: cortes inteligentes e ganchos direto do navegador para o Gemini
// com a chave do próprio usuário, reaproveitando os módulos neutros
// (mesmo modelo, prompt e validação do caminho do servidor). A chave vai só
// no cabeçalho x-goog-api-key para o Google: nunca para o nosso servidor,
// nunca em URL, log ou mensagem de erro.
import {
  finalizeSelectedClips,
  findClipsInputSchema,
  type FindClipsInputValues,
} from "./find-clips-shared";
import type { Clip } from "./clips";
import {
  GeminiClipSelectionProviderError,
  selectClipsWithGemini,
  type GeminiClipSelectionConsent, type GeminiClipSelectionOptions,
} from "./gemini-clip-selection";
import { suggestHookPhraseWithGemini, type HookPhraseInput } from "./gemini-hook-phrase";
import { suggestHookSegmentWithGemini, type HookSegmentInput } from "./gemini-hook-segment"; import { getGeminiErrorDetails, type GeminiErrorDetails } from "./gemini-json";

export class UserGeminiError extends Error { readonly details?: GeminiErrorDetails | undefined;
  constructor(
    message: string,
    readonly status: number | null, details?: GeminiErrorDetails,
  ) {
    super(message);
    this.name = "UserGeminiError"; this.details = details;
  }
}

export function describeUserGeminiError(status: number | null): string {
  if (status === 400 || status === 401 || status === 403)
    return "O Gemini recusou a sua chave (inválida ou sem permissão). Confira a chave Gemini nas Configurações.";
  if (status === 429)
    return "A sua conta Gemini atingiu o limite de uso no momento. Aguarde um pouco ou tente pelo servidor.";
  if (status !== null && status >= 500)
    return "O Gemini está indisponível no momento. Tente de novo ou pelo servidor.";
  if (status === null)
    return "Não foi possível falar com o Gemini (rede). Verifique a conexão ou tente pelo servidor.";
  return "O Gemini não conseguiu concluir esta análise com a sua chave. Tente pelo servidor.";
}

function toUserGeminiError(error: unknown): unknown {
  if (error instanceof GeminiClipSelectionProviderError) {
    return new UserGeminiError(describeUserGeminiError(error.status), error.status, error.details);
  }
  if (error instanceof Error) {
    const match = /HTTP (\d{3})/.exec(error.message);
    if (match) {
      const status = Number(match[1]);
      return new UserGeminiError(describeUserGeminiError(status), status, getGeminiErrorDetails(error) ?? undefined);
    }
    if (error.name === "AbortError" || error.name === "GeminiTimeoutError") return error;
    if (error instanceof TypeError) {
      return new UserGeminiError(describeUserGeminiError(null), null);
    }
  }
  return error;
}

async function withUserGeminiError<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw toUserGeminiError(error);
  }
}

export function findClipsWithUserGeminiKey(
  input: FindClipsInputValues,
  consent: GeminiClipSelectionConsent,
  apiKey: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal, options: GeminiClipSelectionOptions = {},
) {
  return withUserGeminiError(async (): Promise<Clip[]> => {
    const parsed = findClipsInputSchema.parse(input);
    const output = await selectClipsWithGemini(parsed, consent, apiKey, fetcher, signal, options);
    const clips = finalizeSelectedClips(output.clips, parsed);
    if (!clips.length) throw new UserGeminiError("Não encontrei bons trechos neste vídeo.", 422);
    return clips;
  });
}

export function suggestHookPhraseWithUserGeminiKey(
  input: HookPhraseInput,
  apiKey: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  return withUserGeminiError(() => suggestHookPhraseWithGemini(input, apiKey, fetcher, signal));
}

export function suggestHookSegmentWithUserGeminiKey(
  input: HookSegmentInput,
  apiKey: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
) {
  return withUserGeminiError(() => suggestHookSegmentWithGemini(input, apiKey, fetcher, signal));
}
