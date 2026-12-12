import { describe, expect, it, vi } from "vitest";
import {
  generateSecondHook,
  hookPairError,
  hookTestStorageKey,
  hookVersionFileName,
  loadHookB,
  localSecondHook,
  parseSecondHookPhrase,
  parseStoredHookB,
  saveHookB,
  type HookTestStorage,
} from "./hook-test";

function memoryStorage(): HookTestStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

describe("parseSecondHookPhrase", () => {
  it("aceita JSON do provedor e limpa a frase", () => {
    expect(
      parseSecondHookPhrase(JSON.stringify({ hookPhrase: '  "Isso muda tudo" #corte ' }), "Você já viu isso?"),
    ).toBe("Isso muda tudo");
  });

  it("aceita texto puro e objeto", () => {
    expect(parseSecondHookPhrase("Olha esse erro aqui", "Você já viu isso?")).toBe("Olha esse erro aqui");
    expect(parseSecondHookPhrase({ ganchoB: "Ninguém te conta isso" }, "Você já viu isso?")).toBe(
      "Ninguém te conta isso",
    );
  });

  it("rejeita frase vazia, longa ou igual à atual (sem acento/pontuação)", () => {
    expect(() => parseSecondHookPhrase("", "Gancho atual")).toThrow(/Gancho B/);
    expect(() => parseSecondHookPhrase("x".repeat(81), "Gancho atual")).toThrow(/80 caracteres/);
    expect(() => parseSecondHookPhrase("voce ja viu isso", "Você já viu isso?")).toThrow(/igual ao gancho atual/);
  });
});

describe("hookPairError", () => {
  it("exige os dois ganchos diferentes", () => {
    expect(hookPairError("", "Outro gancho")).toMatch(/Gancho A/);
    expect(hookPairError("Mesmo gancho", "mesmo gancho!")).toMatch(/igual/);
    expect(hookPairError("Você já viu isso?", "Isso muda tudo")).toBeNull();
  });
});

describe("localSecondHook", () => {
  it("inverte pergunta em afirmação e afirmação em pergunta", () => {
    const statement = localSecondHook({ title: "Erro que trava o canal", currentHook: "Você já viu isso?" });
    expect(statement.endsWith("?")).toBe(false);
    expect(statement.toLowerCase()).toContain("erro que trava o canal");
    const question = localSecondHook({ title: "Erro que trava o canal", currentHook: "Isso muda tudo" });
    expect(question.endsWith("?")).toBe(true);
    expect(question).not.toBe("Isso muda tudo");
  });
});

describe("hookVersionFileName", () => {
  it("gera nomes distinguíveis para as duas versões", () => {
    expect(hookVersionFileName("meu-corte.mp4", "a")).toBe("meu-corte-gancho-a.mp4");
    expect(hookVersionFileName("meu-corte.mp4", "b")).toBe("meu-corte-gancho-b.mp4");
    expect(hookVersionFileName("corta-meu-corte.webm", "b")).toBe("corta-meu-corte-gancho-b.webm");
  });

  it("não duplica o sufixo e completa a extensão", () => {
    expect(hookVersionFileName("meu-corte-gancho-a.mp4", "b")).toBe("meu-corte-gancho-b.mp4");
    expect(hookVersionFileName("meu-corte", "a")).toBe("meu-corte-gancho-a.mp4");
    expect(hookVersionFileName("", "b")).toBe("corta-corte-gancho-b.mp4");
  });
});

describe("persistência do Gancho B", () => {
  it("guarda à parte, por corte, sem tocar em outra chave", () => {
    const storage = memoryStorage();
    storage.data.set("corta:clip:1", JSON.stringify({ hook: "Gancho oficial" }));
    const saved = saveHookB("clip-1", "  Outro ângulo  ", "ai", storage, 123);
    expect(saved).toEqual({ phrase: "Outro ângulo", source: "ai", updatedAt: 123 });
    expect(loadHookB("clip-1", storage)).toEqual(saved);
    expect(loadHookB("clip-2", storage)).toBeNull();
    expect(storage.data.get("corta:clip:1")).toContain("Gancho oficial");
    expect([...storage.data.keys()]).toContain(hookTestStorageKey("clip-1"));
  });

  it("apaga quando a frase fica vazia e ignora conteúdo inválido", () => {
    const storage = memoryStorage();
    saveHookB("clip-1", "Outro ângulo", "manual", storage, 1);
    expect(saveHookB("clip-1", "   ", "manual", storage, 2)).toBeNull();
    expect(loadHookB("clip-1", storage)).toBeNull();
    expect(parseStoredHookB("não é json")).toBeNull();
    expect(parseStoredHookB(JSON.stringify({ phrase: "", source: "ai" }))).toBeNull();
    expect(parseStoredHookB(JSON.stringify({ phrase: "Ok", source: "x" }))?.source).toBe("manual");
  });
});

describe("generateSecondHook", () => {
  it("sem chave, usa a variação local avisando o caminho", async () => {
    const fetchImpl = vi.fn();
    const result = await generateSecondHook(
      { title: "Erro que trava o canal", currentHook: "Você já viu isso?" },
      { apiKey: null, fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result.source).toBe("local");
    expect(result.notice).toMatch(/variação local/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("com chave, chama o provedor mockado e valida a resposta", async () => {
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"hookPhrase":"Isso muda tudo"}' }] } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const result = await generateSecondHook(
      { title: "Erro", currentHook: "Você já viu isso?", transcript: "trecho" },
      { apiKey: "chave-de-teste", fetchImpl: fetchImpl as unknown as typeof fetch },
    );
    expect(result).toMatchObject({ phrase: "Isso muda tudo", source: "ai" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-de-teste");
    expect(String(init.body)).toContain("Gancho A");
  });

  it("erro do provedor vira mensagem em português", async () => {
    const fetchImpl = vi.fn(async () => new Response("nope", { status: 403 }));
    await expect(
      generateSecondHook(
        { title: "Erro", currentHook: "Você já viu isso?" },
        { apiKey: "chave", fetchImpl: fetchImpl as unknown as typeof fetch },
      ),
    ).rejects.toThrow(/recusou a chave/);
  });
});
