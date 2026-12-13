import { describe, expect, it } from "vitest";

import {
  API_KEY_STORAGE_KEYS,
  maskApiKey,
  readApiKey,
  readApiKeyUseEnabled,
  readApiKeys,
  readGroqTranscriptionNoticeAcknowledged,
  resolveUserApiKey,
  saveApiKeyUseEnabled,
  saveGroqTranscriptionNoticeAcknowledged,
  removeApiKey,
  saveApiKey,
  validateApiKey,
  type ApiKeyStorage,
} from "./api-keys";

function fakeStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  const storage: ApiKeyStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => {
      values.set(key, value);
    },
    removeItem: (key) => {
      values.delete(key);
    },
  };
  return { storage, values };
}

const throwingStorage: ApiKeyStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  },
};

describe("validateApiKey", () => {
  it("aceita uma chave sem espaços e remove espaços das pontas ao colar", () => {
    expect(validateApiKey("  AIza-exemplo_123  ")).toEqual({ ok: true, value: "AIza-exemplo_123" });
  });

  it("rejeita chave vazia ou só com espaços, com mensagem em português", () => {
    expect(validateApiKey("")).toEqual({ ok: false, message: "Cole a chave antes de salvar." });
    expect(validateApiKey("   ")).toEqual({ ok: false, message: "Cole a chave antes de salvar." });
  });

  it("rejeita espaços no meio da chave", () => {
    const result = validateApiKey("AIza exemplo");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("não pode conter espaços");
    expect(validateApiKey("AIza\texemplo").ok).toBe(false);
  });
});

describe("maskApiKey", () => {
  it("mostra só os últimos 4 caracteres", () => {
    expect(maskApiKey("AIzaSyExemplo1234")).toBe("••••1234");
    expect(maskApiKey("gsk_exemplo_abcd")).toBe("••••abcd");
  });

  it("não revela chaves curtas nem quebra com chave vazia", () => {
    expect(maskApiKey("abc")).toBe("••••");
    expect(maskApiKey("abcd")).toBe("••••");
    expect(maskApiKey("")).toBe("");
    expect(maskApiKey("   ")).toBe("");
  });
});

describe("saveApiKey / readApiKey / removeApiKey", () => {
  it("salva e lê as chaves de Gemini e Groq separadas neste navegador", () => {
    const { storage, values } = fakeStorage();
    expect(saveApiKey("gemini", "gemini-chave-1111", storage)).toEqual({
      ok: true,
      value: "gemini-chave-1111",
    });
    expect(saveApiKey("groq", "groq-chave-2222", storage).ok).toBe(true);
    expect(values.get(API_KEY_STORAGE_KEYS.gemini)).toBe("gemini-chave-1111");
    expect(values.get(API_KEY_STORAGE_KEYS.groq)).toBe("groq-chave-2222");
    expect(readApiKey("gemini", storage)).toBe("gemini-chave-1111");
    expect(readApiKeys(storage)).toMatchObject({
      gemini: "gemini-chave-1111",
      groq: "groq-chave-2222",
      pixabay: null,
    });
  });

  it("remove só a chave do provedor escolhido", () => {
    const { storage } = fakeStorage();
    saveApiKey("gemini", "gemini-chave-1111", storage);
    saveApiKey("groq", "groq-chave-2222", storage);
    expect(removeApiKey("gemini", storage)).toBe(true);
    expect(readApiKeys(storage)).toMatchObject({ gemini: null, groq: "groq-chave-2222", pixabay: null });
  });

  it("lê null quando não há chave salva", () => {
    const { storage } = fakeStorage();
    expect(readApiKey("gemini", storage)).toBeNull();
    expect(readApiKeys(storage)).toMatchObject({ gemini: null, groq: null, pixabay: null });
  });

  it("não salva chave inválida", () => {
    const { storage, values } = fakeStorage();
    expect(saveApiKey("gemini", "com espaço", storage).ok).toBe(false);
    expect(saveApiKey("groq", "", storage).ok).toBe(false);
    expect(values.size).toBe(0);
  });

  it("ignora valor inválido que já esteja no armazenamento", () => {
    const { storage } = fakeStorage({ [API_KEY_STORAGE_KEYS.gemini]: "com espaço" });
    expect(readApiKey("gemini", storage)).toBeNull();
  });
});

describe("falha de armazenamento", () => {
  it("ler com armazenamento bloqueado devolve null, sem lançar", () => {
    expect(readApiKey("gemini", throwingStorage)).toBeNull();
    expect(readApiKeys(throwingStorage)).toMatchObject({ gemini: null, groq: null, pixabay: null });
  });

  it("salvar com armazenamento bloqueado devolve mensagem em português", () => {
    const result = saveApiKey("groq", "groq-chave-2222", throwingStorage);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("armazenamento deste navegador");
  });

  it("remover com armazenamento bloqueado devolve false, sem lançar", () => {
    expect(removeApiKey("gemini", throwingStorage)).toBe(false);
  });

  it("sem armazenamento disponível, não salva nem lê", () => {
    expect(readApiKey("gemini", null)).toBeNull();
    expect(saveApiKey("gemini", "gemini-chave-1111", null).ok).toBe(false);
    expect(removeApiKey("gemini", null)).toBe(false);
  });
});

describe("chave da Pixabay (Passo 44)", () => {
  it("salva, lê e remove a chave da Pixabay separada das demais", () => {
    const { storage, values } = fakeStorage();
    expect(saveApiKey("pixabay", "pixabay-chave-3333", storage).ok).toBe(true);
    expect(API_KEY_STORAGE_KEYS.pixabay).toBe("corta-api-key-pixabay"); expect(values.get("corta-api-key-pixabay")).toBe("pixabay-chave-3333");
    expect(readApiKey("pixabay", storage)).toBe("pixabay-chave-3333");
    expect(readApiKeys(storage)).toMatchObject({ gemini: null, groq: null, pixabay: "pixabay-chave-3333" });
    expect(removeApiKey("pixabay", storage)).toBe(true);
    expect(readApiKey("pixabay", storage)).toBeNull();
  });
});

describe("uso das chaves do usuário (Passo 25)", () => {
  it("com chave salva e interruptor ligado, resolve a chave", () => {
    const { storage } = fakeStorage({ [API_KEY_STORAGE_KEYS.groq]: "gsk-1234" });
    expect(readApiKeyUseEnabled("groq", storage)).toBe(true);
    expect(resolveUserApiKey("groq", storage)).toBe("gsk-1234");
  });
  it("desligado volta ao servidor sem apagar a chave", () => {
    const { storage } = fakeStorage({ [API_KEY_STORAGE_KEYS.gemini]: "AIza-1234" });
    saveApiKeyUseEnabled("gemini", false, storage);
    expect(resolveUserApiKey("gemini", storage)).toBeNull();
    expect(readApiKey("gemini", storage)).toBe("AIza-1234");
    saveApiKeyUseEnabled("gemini", true, storage);
    expect(resolveUserApiKey("gemini", storage)).toBe("AIza-1234");
  });
  it("sem chave salva, resolve null", () => {
    const { storage } = fakeStorage();
    expect(resolveUserApiKey("groq", storage)).toBeNull();
    expect(resolveUserApiKey("gemini", null)).toBeNull();
  });
  it("aviso Groq é lembrado após confirmar", () => {
    const { storage } = fakeStorage();
    expect(readGroqTranscriptionNoticeAcknowledged(storage)).toBe(false);
    saveGroqTranscriptionNoticeAcknowledged(storage);
    expect(readGroqTranscriptionNoticeAcknowledged(storage)).toBe(true);
  });
});
