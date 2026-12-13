/**
 * Chaves de API do usuário (Gemini, Groq e Pixabay).
 *
 * As chaves ficam guardadas só no navegador do usuário (localStorage):
 * nunca vão para o nosso servidor e nunca entram em log. A tela de
 * Configurações salva/remove aqui; o uso lê com `readApiKey` /
 * `readApiKeys` direto do aparelho do usuário. A chave da Pixabay alimenta
 * a busca do banco de imagem e vídeo para B-roll, direto do navegador
 * para a API da Pixabay.
 */

export type ApiKeyProvider = "gemini" | "groq" | "pexels" | "pixabay";

export type ApiKeyStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export const API_KEY_PROVIDERS: readonly ApiKeyProvider[] = ["gemini", "groq", "pexels", "pixabay"];

export const API_KEY_STORAGE_KEYS: Record<ApiKeyProvider, string> = {
  gemini: "corta-api-key-gemini",
  groq: "corta-api-key-groq",
  pexels: "corta-api-key-pexels", pixabay: "corta-api-key-pixabay",
};

export type ApiKeyValidation = { ok: true; value: string } | { ok: false; message: string };

const STORAGE_ERROR_MESSAGE =
  "Não foi possível acessar o armazenamento deste navegador. Verifique se ele está liberado para este site e tente de novo.";

function browserStorage(): ApiKeyStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Validação básica de formato: não vazia e sem espaços no meio.
 * Espaços nas pontas (comuns ao colar) são removidos. Não chama a API
 * do provedor: quem confere se a chave funciona é o uso.
 */
export function validateApiKey(raw: string): ApiKeyValidation {
  const value = raw.trim();
  if (!value) {
    return { ok: false, message: "Cole a chave antes de salvar." };
  }
  if (/\s/.test(value)) {
    return {
      ok: false,
      message:
        "A chave não pode conter espaços. Confira se copiou a chave inteira, sem espaços no meio.",
    };
  }
  return { ok: true, value };
}

/** Máscara para exibição: só os últimos 4 caracteres, nunca a chave inteira. */
export function maskApiKey(key: string): string {
  const value = key.trim();
  if (!value) return "";
  if (value.length <= 4) return "••••";
  return `••••${value.slice(-4)}`;
}

/**
 * Lê a chave salva do provedor neste navegador, ou `null` quando não há
 * chave válida salva.
 */
export function readApiKey(
  provider: ApiKeyProvider,
  storage: ApiKeyStorage | null = browserStorage(),
): string | null {
  if (!storage) return null;
  try {
    const stored = storage.getItem(API_KEY_STORAGE_KEYS[provider]);
    if (!stored) return null;
    const validation = validateApiKey(stored);
    return validation.ok ? validation.value : null;
  } catch {
    return null;
  }
}

/** Lê as chaves de todos os provedores de uma vez. */
export function readApiKeys(
  storage: ApiKeyStorage | null = browserStorage(),
): Record<ApiKeyProvider, string | null> {
  return {
    gemini: readApiKey("gemini", storage),
    groq: readApiKey("groq", storage),
    pexels: readApiKey("pexels", storage), pixabay: readApiKey("pixabay", storage),
  };
}

/** Valida e salva a chave só neste navegador. Nunca envia para servidor. */
export function saveApiKey(
  provider: ApiKeyProvider,
  raw: string,
  storage: ApiKeyStorage | null = browserStorage(),
): ApiKeyValidation {
  const validation = validateApiKey(raw);
  if (!validation.ok) return validation;
  if (!storage) return { ok: false, message: STORAGE_ERROR_MESSAGE };
  try {
    storage.setItem(API_KEY_STORAGE_KEYS[provider], validation.value);
  } catch {
    return { ok: false, message: STORAGE_ERROR_MESSAGE };
  }
  return validation;
}

/** Remove a chave salva deste navegador. `false` se o armazenamento falhar. */
export function removeApiKey(
  provider: ApiKeyProvider,
  storage: ApiKeyStorage | null = browserStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.removeItem(API_KEY_STORAGE_KEYS[provider]);
    return true;
  } catch {
    return false;
  }
}

// Passo 25: uso das chaves do usuário direto do navegador (opt-in por
// interruptor nas Configurações; ligado por padrão quando há chave salva).
// Desligar volta ao caminho do servidor sem apagar a chave. A Pexels não
// tem caminho pelo servidor: sem chave salva, a busca mostra o convite
// para cadastrar, então o cartão dela não exibe interruptor.
export const API_KEY_USE_STORAGE_KEYS: Record<ApiKeyProvider, string> = {
  gemini: "corta-api-key-use-gemini",
  groq: "corta-api-key-use-groq",
  pexels: "corta-api-key-use-pexels", pixabay: "corta-api-key-use-pixabay",
};

export const GROQ_TRANSCRIPTION_NOTICE_STORAGE_KEY = "corta-groq-transcription-notice-acknowledged";

export function readApiKeyUseEnabled(
  provider: ApiKeyProvider,
  storage: ApiKeyStorage | null = browserStorage(),
): boolean {
  try {
    return storage?.getItem(API_KEY_USE_STORAGE_KEYS[provider]) !== "0";
  } catch {
    return true;
  }
}

export function saveApiKeyUseEnabled(
  provider: ApiKeyProvider,
  enabled: boolean,
  storage: ApiKeyStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(API_KEY_USE_STORAGE_KEYS[provider], enabled ? "1" : "0");
  } catch {
    // Sem armazenamento disponível, a preferência vale só nesta sessão.
  }
}

/** Chave a usar direto do navegador, ou null para seguir pelo servidor. */
export function resolveUserApiKey(
  provider: ApiKeyProvider,
  storage: ApiKeyStorage | null = browserStorage(),
): string | null {
  if (!readApiKeyUseEnabled(provider, storage)) return null;
  return readApiKey(provider, storage);
}

export function readGroqTranscriptionNoticeAcknowledged(
  storage: ApiKeyStorage | null = browserStorage(),
): boolean {
  try {
    return storage?.getItem(GROQ_TRANSCRIPTION_NOTICE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveGroqTranscriptionNoticeAcknowledged(
  storage: ApiKeyStorage | null = browserStorage(),
): void {
  try {
    storage?.setItem(GROQ_TRANSCRIPTION_NOTICE_STORAGE_KEY, "1");
  } catch {
    // Sem armazenamento, o aviso volta na próxima sessão.
  }
}
