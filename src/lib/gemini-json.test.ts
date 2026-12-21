import { describe, expect, it, vi } from "vitest";
import {
  assertGeminiNotBlocked,
  GeminiJsonError,
  parseGeminiJson,
  tryParseGeminiJson,
  withGeminiJsonRetry,
} from "./gemini-json";

describe("parseGeminiJson", () => {
  it("faz parse de JSON puro", () => {
    expect(parseGeminiJson('{"clips":[{"title":"a"}]}')).toEqual({
      clips: [{ title: "a" }],
    });
  });

  it("aceita cerca markdown ```json", () => {
    expect(parseGeminiJson("```json\n{\"phrase\":\"oi\"}\n```")).toEqual({
      phrase: "oi",
    });
  });

  it("ignora prosa antes e depois do JSON", () => {
    const text = 'Claro! Aqui está: {"a":1} Espero que ajude {de verdade}.';
    expect(parseGeminiJson(text)).toEqual({ a: 1 });
  });

  it("extrai array balanceado com chaves dentro de strings", () => {
    const text = 'resultado: [{"title":"fecha } aqui"},{"title":"b"}] fim';
    expect(parseGeminiJson(text)).toEqual([{ title: "fecha } aqui" }, { title: "b" }]);
  });

  it("remove vírgulas finais", () => {
    expect(parseGeminiJson('{"a":[1,2,],"b":3,}')).toEqual({ a: [1, 2], b: 3 });
  });

  it("aceita aspas tipográficas como delimitadores", () => {
    expect(parseGeminiJson("{\u201ctitle\u201d:\u201cOi\u201d}")).toEqual({ title: "Oi" });
  });

  it("preserva aspas tipográficas dentro de string válida", () => {
    expect(parseGeminiJson('{"title":"ele disse \u201coi\u201d"}')).toEqual({
      title: "ele disse \u201coi\u201d",
    });
  });

  it("fecha JSON truncado no meio de uma string", () => {
    expect(parseGeminiJson('{"clips":[{"title":"corte bom"},{"title":"cort')).toEqual({
      clips: [{ title: "corte bom" }, { title: "cort" }],
    });
  });

  it("fecha JSON truncado após elemento completo", () => {
    expect(parseGeminiJson('{"clips":[{"start":1,"end":9},{"start":10')).toEqual({
      clips: [{ start: 1, end: 9 }, { start: 10 }],
    });
  });

  it("descarta elemento truncado sem valor e salva o prefixo", () => {
    expect(parseGeminiJson('{"clips":[{"title":"a"},{"title"')).toEqual({
      clips: [{ title: "a" }],
    });
  });

  it("falha com mensagem amigável para resposta vazia", () => {
    expect(() => parseGeminiJson("")).toThrow(GeminiJsonError);
    expect(() => parseGeminiJson("   ")).toThrow(/Tente rodar de novo/);
    expect(() => parseGeminiJson(null)).toThrow(GeminiJsonError);
    expect(() => parseGeminiJson(undefined)).toThrow(GeminiJsonError);
  });

  it("falha com mensagem amigável para texto sem JSON", () => {
    expect(() => parseGeminiJson("não consegui analisar")).toThrow(/vídeo menor/);
    expect(tryParseGeminiJson("não consegui")).toBeNull();
  });
});

describe("assertGeminiNotBlocked", () => {
  it("lança para finishReason SAFETY", () => {
    expect(() =>
      assertGeminiNotBlocked({ candidates: [{ finishReason: "SAFETY" }] }),
    ).toThrow(GeminiJsonError);
  });

  it("lança para promptFeedback.blockReason", () => {
    expect(() =>
      assertGeminiNotBlocked({ promptFeedback: { blockReason: "SAFETY" } }),
    ).toThrow(/outro trecho/);
  });

  it("não lança para STOP nem MAX_TOKENS (parser tenta reparar)", () => {
    expect(() =>
      assertGeminiNotBlocked({ candidates: [{ finishReason: "STOP" }] }),
    ).not.toThrow();
    expect(() =>
      assertGeminiNotBlocked({ candidates: [{ finishReason: "MAX_TOKENS" }] }),
    ).not.toThrow();
    expect(() => assertGeminiNotBlocked(null)).not.toThrow();
  });
});

describe("withGeminiJsonRetry", () => {
  it("tenta 1 vez mais quando o formato vem inválido", async () => {
    const attempt = vi
      .fn()
      .mockRejectedValueOnce(new GeminiJsonError())
      .mockResolvedValueOnce("ok");
    await expect(withGeminiJsonRetry(attempt)).resolves.toBe("ok");
    expect(attempt).toHaveBeenCalledTimes(2);
    expect(attempt).toHaveBeenNthCalledWith(1, 0, expect.any(AbortSignal));
    expect(attempt).toHaveBeenNthCalledWith(2, 1, expect.any(AbortSignal)); }); it("Passo 48: timeout não trava nem repete a tentativa", async () => { const attempt = vi.fn(() => new Promise<string>(() => {})); await expect(withGeminiJsonRetry(attempt, { timeoutMs: 10, label: "o gancho" })).rejects.toMatchObject({ name: "GeminiTimeoutError" }); expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("não repete erros que não são de formato", async () => {
    const attempt = vi.fn().mockRejectedValue(new Error("rede"));
    await expect(withGeminiJsonRetry(attempt)).rejects.toThrow("rede");
    expect(attempt).toHaveBeenCalledTimes(1);
  });

  it("propaga o erro amigável se a segunda tentativa também falhar", async () => {
    const attempt = vi.fn().mockRejectedValue(new GeminiJsonError());
    await expect(withGeminiJsonRetry(attempt)).rejects.toThrow(/Tente rodar de novo/);
    expect(attempt).toHaveBeenCalledTimes(2);
  });
});
