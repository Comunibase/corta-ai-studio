import { describe, expect, it, vi } from "vitest";
import {
  adjustGeminiBodyForModel,
  fetchGeminiGenerateContent,
  GEMINI_FREE_MODELS,
  GeminiFreeModelsExhaustedError,
  type GeminiModelEvent,
} from "./gemini-models";
const ok = () =>
  new Response(JSON.stringify({ candidates: [] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
const status = (code: number) => new Response("erro", { status: code });
describe("rodizio de modelos Gemini gratuitos (Passo 64)", () => {
  it("escada so tem modelos gratuitos, do mais leve ao mais pesado", () => {
    expect(GEMINI_FREE_MODELS[0]).toBe("gemini-3.5-flash-lite");
    expect(GEMINI_FREE_MODELS).toContain("gemini-2.5-flash-lite");
    expect(GEMINI_FREE_MODELS).toContain("gemini-4-hydrogen");
    expect(GEMINI_FREE_MODELS.some((m) => m.includes("pro"))).toBe(false);
    expect(GEMINI_FREE_MODELS.some((m) => m.includes("carbon"))).toBe(false);
    expect(GEMINI_FREE_MODELS.some((m) => m.includes("neon"))).toBe(false);
  });
  it("troca de modelo em 429 na mesma chave e avisa a tela", async () => {
    const events: GeminiModelEvent[] = [];
    const fetcher = vi.fn().mockResolvedValueOnce(status(429)).mockResolvedValueOnce(ok());
    const result = await fetchGeminiGenerateContent({
      apiKey: "chave-do-usuario",
      body: { contents: [] },
      fetcher: fetcher as unknown as typeof fetch,
      waitMs: 1,
      sleep: async () => {},
      onModel: (event) => events.push(event),
    });
    expect(result.model).toBe("gemini-3.1-flash-lite");
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("gemini-3.5-flash-lite");
    expect(String(fetcher.mock.calls[1]?.[0])).toContain("gemini-3.1-flash-lite");
    expect(fetcher.mock.calls[1]?.[1]?.headers["x-goog-api-key"]).toBe("chave-do-usuario");
    expect(events.map((e) => e.reason)).toEqual(["inicio", "limite"]);
  });
  it("troca de modelo quando demora (timeout por modelo)", async () => {
    const fetcher = vi.fn((_url: string, init?: RequestInit) =>
      String(_url).includes("gemini-3.5")
        ? new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          })
        : Promise.resolve(ok()),
    );
    const result = await fetchGeminiGenerateContent({
      apiKey: "k",
      body: {},
      fetcher: fetcher as unknown as typeof fetch,
      timeoutMs: 10,
      sleep: async () => {},
    });
    expect(result.model).toBe("gemini-3.1-flash-lite");
  });
  it("nao troca de modelo em erro de chave/pedido (400)", async () => {
    const fetcher = vi.fn().mockResolvedValue(status(400));
    const result = await fetchGeminiGenerateContent({
      apiKey: "k",
      body: {},
      fetcher: fetcher as unknown as typeof fetch,
      sleep: async () => {},
    });
    expect(result.response.status).toBe(400);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("esgota a escada com erro amigavel", async () => {
    const fetcher = vi.fn().mockResolvedValue(status(429));
    await expect(
      fetchGeminiGenerateContent({
        apiKey: "k",
        body: {},
        fetcher: fetcher as unknown as typeof fetch,
        models: ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"],
        sleep: async () => {},
      }),
    ).rejects.toBeInstanceOf(GeminiFreeModelsExhaustedError);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("ajusta thinkingLevel para thinkingBudget no Gemini 2.5", () => {
    const body = adjustGeminiBodyForModel(
      { generationConfig: { thinkingConfig: { thinkingLevel: "minimal" } } },
      "gemini-2.5-flash-lite",
    ) as { generationConfig: { thinkingConfig: Record<string, unknown> } };
    expect(body["generationConfig"].thinkingConfig).toEqual({ thinkingBudget: 0 });
  });
});
