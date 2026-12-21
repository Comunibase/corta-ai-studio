import { describe, expect, it, vi } from "vitest";

import {
  buildGeminiClipSelectionBody,
  GEMINI_CLIP_SELECTION_MODEL,
  selectClipsWithGemini,
  GeminiClipSelectionProviderError,
} from "./gemini-clip-selection.server";
import { findClipsInputSchema } from "./clips.functions"; import { formatGeminiErrorDetails, getGeminiErrorDetails } from "./gemini-json";

const consent = { acceptedFreeTierDataUse: true as const, videoVisibility: "test" as const };
const input = findClipsInputSchema.parse({
  duration: 60,
  segments: [{ start: 0, end: 20, text: "Uma fala de teste." }],
  minClipSeconds: 10,
  maxClipSeconds: 30,
  maxClips: 2,
  visualEvidence: [{ time: 12, imageData: "data:image/jpeg;base64,ZmFrZQ==" }],
});
const validOutput = {
  clips: [{
    title: "Momento marcante",
    hook: "Olha o que aconteceu",
    start: 5,
    end: 20,
    score: 90,
    reason: "A ideia tem começo e conclusão.",
    hashtags: ["#video", "#cortes", "#shorts"],
    cropKeyframes: [{ at: 12, x: 62 }],
  }],
};

describe("Gemini clip selection adapter", () => {
  it("builds a GenerateContent request with transcript, timestamped JPEG and JSON output", () => {
    const body = buildGeminiClipSelectionBody(input, consent);
    expect(GEMINI_CLIP_SELECTION_MODEL).toBe("gemini-3.5-flash-lite");
    expect(body.contents[0]?.parts).toEqual(expect.arrayContaining([
      { text: expect.stringContaining("Transcrição") },
      { text: "Quadro do vídeo em 12.0 segundos:" },
      { inlineData: { mimeType: "image/jpeg", data: "ZmFrZQ==" } },
    ]));
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(JSON.stringify(body)).not.toContain("data:image/jpeg;base64");
  });

  it("requires explicit free-tier consent for test media", () => {
    expect(() => buildGeminiClipSelectionBody(input, {
      acceptedFreeTierDataUse: false,
      videoVisibility: "test",
    } as never)).toThrow();
    expect(() => buildGeminiClipSelectionBody(input, {
      acceptedFreeTierDataUse: true,
      videoVisibility: "public",
    } as never)).toThrow();
  });

  it("rejects invalid and oversized frame payloads before provider work", () => {
    expect(() => buildGeminiClipSelectionBody({
      ...input,
      visualEvidence: [{ time: 1, imageData: "data:image/png;base64,ZmFrZQ==" }],
    }, consent)).toThrow();
    expect(() => buildGeminiClipSelectionBody({
      ...input,
      visualEvidence: Array.from({ length: 24 }, (_, index) => ({
        time: index,
        imageData: "data:image/jpeg;base64," + "A".repeat(400_000),
      })),
    }, consent)).toThrow(/limite/);
  });

  it("calls Gemini and validates the returned clip schema", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(validOutput) }] } }],
    }), { status: 200 }));
    const result = await selectClipsWithGemini(input, consent, "test-key", fetcher);
    expect(result).toEqual(validOutput);
    expect(fetcher).toHaveBeenCalledOnce();
    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toContain(`/models/${GEMINI_CLIP_SELECTION_MODEL}:generateContent`);
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe("test-key");
  });

  it("preserves the upstream HTTP status without exposing provider body", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("private API detail", { status: 400 }));
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher))
      .rejects.toBeInstanceOf(GeminiClipSelectionProviderError);
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher))
      .rejects.toThrow("Gemini retornou HTTP 400");
  });

  it("does not call the provider without a server API key", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(selectClipsWithGemini(input, consent, " ", fetcher))
      .rejects.toThrow(/Chave do Gemini não configurada/);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("forwards cancellation to the provider", async () => {
    const controller = new AbortController();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(validOutput) }] } }],
    }), { status: 200 }));
    await selectClipsWithGemini(input, consent, "test-key", fetcher, controller.signal);
    expect(fetcher.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
  });
});

describe("Passo 47: escada de recuperação da seleção de cortes", () => {
  const textResponse = (text: string, finishReason = "STOP") =>
    new Response(
      JSON.stringify({
        candidates: [{ finishReason, content: { parts: [{ text }] } }],
      }),
      { status: 200 },
    );
  const bodies = (fetcher: ReturnType<typeof vi.fn>) =>
    fetcher.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)));

  it("degrada schema+mime -> só mime -> sem mime, só prompt", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(textResponse("Desculpe, não consigo responder em JSON."))
      .mockResolvedValueOnce(textResponse("Ainda sem JSON por aqui."))
      .mockResolvedValueOnce(textResponse(JSON.stringify(validOutput)));
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher)).resolves.toEqual(
      validOutput,
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
    const [first, second, third] = bodies(fetcher);
    expect(first.generationConfig.responseFormat.text.mimeType).toBe("APPLICATION_JSON");
    expect(first.generationConfig.responseFormat.text.schema.type).toBe("object");
    expect(first.generationConfig.thinkingConfig).toEqual({ thinkingLevel: "minimal" });
    expect(first.generationConfig.maxOutputTokens).toBe(16_000);
    expect(second.generationConfig.responseFormat.text.schema).toBeUndefined();
    expect(second.generationConfig.responseMimeType).toBe("application/json");
    expect(third.generationConfig.responseMimeType).toBeUndefined();
    expect(third.generationConfig.responseFormat).toBeUndefined();
    expect(JSON.stringify(third)).not.toContain("inlineData");
    expect(JSON.stringify(third)).toContain("SOMENTE com JSON");
  });

  it("HTTP 400 no schema desce a escada em vez de desistir", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(new Response("schema recusado", { status: 400 }))
      .mockResolvedValueOnce(textResponse(JSON.stringify(validOutput)));
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher)).resolves.toEqual(
      validOutput,
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(bodies(fetcher)[1].generationConfig.responseFormat.text.schema).toBeUndefined();
  });

  it("salvamento parcial aproveita cortes completos de array truncado", async () => {
    const truncated = `{"clips":[${JSON.stringify(validOutput.clips[0])},{"title":"cortado no meio","start":30,"en`;
    const fetcher = vi.fn().mockResolvedValue(textResponse(truncated, "MAX_TOKENS"));
    const result = await selectClipsWithGemini(input, consent, "test-key", fetcher);
    expect(result.clips).toHaveLength(1);
    expect(result.clips[0]?.title).toBe("Momento marcante");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("sanitiza JSON válido fora das regras estritas em vez de falhar", async () => {
    const foraDasRegras = {
      clips: [
        {
          title: "Um título muito mais longo do que o limite permitido pela tela do aplicativo inteiro",
          hook: "g".repeat(200),
          start: "5",
          end: 20,
          score: 140,
          reason: "r".repeat(400),
          hashtags: ["#a", "#b", "#c", "#d", "#e", "#f", "#g"],
        },
      ],
    };
    const fetcher = vi.fn().mockResolvedValue(textResponse(JSON.stringify(foraDasRegras)));
    const result = await selectClipsWithGemini(input, consent, "test-key", fetcher);
    expect(result.clips[0]?.title.length).toBeLessThanOrEqual(60);
    expect(result.clips[0]?.hook.length).toBeLessThanOrEqual(120);
    expect(result.clips[0]?.score).toBe(100);
    expect(result.clips[0]?.reason.length).toBeLessThanOrEqual(300);
    expect(result.clips[0]?.hashtags).toHaveLength(5);
  });

  it("ignora parts de pensamento ao extrair o JSON", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: "STOP",
              content: {
                parts: [
                  { thought: true, text: "pensando {sem json válido" },
                  { text: JSON.stringify(validOutput) },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    await expect(selectClipsWithGemini(input, consent, "test-key", fetcher)).resolves.toEqual(
      validOutput,
    );
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("falha final carrega diagnóstico copiável sem a chave", async () => {
    const prose = `Não vou responder em JSON. ${"x".repeat(400)}`;
    const fetcher = vi.fn().mockImplementation(async () => textResponse(prose));
    const error = await selectClipsWithGemini(input, consent, "test-key", fetcher).catch(
      (caught: unknown) => caught,
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
    const details = getGeminiErrorDetails(error);
    expect(details?.stage).toBe("seleção de cortes");
    expect(details?.finishReason).toBe("STOP");
    expect(details?.responseLength).toBe(prose.length);
    expect(details?.responsePreview).toHaveLength(300);
    expect(details?.attempts).toHaveLength(3);
    const formatted = formatGeminiErrorDetails(details!);
    expect(formatted).toContain("Etapa: seleção de cortes");
    expect(formatted).toContain("finishReason: STOP");
    expect(formatted).toContain(`Tamanho da resposta: ${prose.length} caracteres`);
    expect(formatted).not.toContain("test-key"); }); it("Passo 48: timeout por degrau desce a escada e avisa o fallback", async () => { let calls = 0; const fetcher = vi.fn().mockImplementation(async () => { calls += 1; if (calls === 1) return new Promise<Response>(() => {}); return textResponse(JSON.stringify(validOutput)); }); const onFallback = vi.fn(); const result = await selectClipsWithGemini(input, consent, "test-key", fetcher, undefined, { attemptTimeoutMs: 10, totalTimeoutMs: 5_000, onFallback }); expect(result.clips).toHaveLength(1); expect(fetcher).toHaveBeenCalledTimes(2); expect(onFallback).toHaveBeenCalledWith({ fromRung: 0, toRung: 1, reason: "timeout" }); }); it("Passo 48: teto total vira erro amigável com detalhes copiáveis", async () => { const fetcher = vi.fn().mockImplementation(async () => new Promise<Response>(() => {})); const error = await selectClipsWithGemini(input, consent, "test-key", fetcher, undefined, { attemptTimeoutMs: 10, totalTimeoutMs: 25 }).catch((caught: unknown) => caught); expect(error).toMatchObject({ name: "GeminiTimeoutError" }); expect((error as { details: string }).details).toContain("timeout total"); expect((error as Error).message).toContain("demorou mais que o normal"); }); it("Passo 48: cancelamento aborta a tentativa em andamento", async () => { const controller = new AbortController(); const fetcher = vi.fn().mockImplementation(async () => new Promise<Response>(() => {})); const pending = selectClipsWithGemini(input, consent, "test-key", fetcher, controller.signal, { attemptTimeoutMs: 60_000, totalTimeoutMs: 120_000 }); controller.abort(); await expect(pending).rejects.toMatchObject({ name: "AbortError" }); expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });
});
