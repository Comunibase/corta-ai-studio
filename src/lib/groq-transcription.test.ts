import { describe, expect, it, vi } from "vitest";

import {
  GROQ_TRANSCRIPTION_MODEL,
  GROQ_TRANSCRIPTION_URL,
  GroqTranscriptionError,
  buildGroqTranscriptionForm,
  describeGroqTranscriptionError, extractGroqProviderMessage, formatGroqErrorDetails, sanitizeGroqProviderMessage,
  parseGroqTranscriptionResponse,
  createRequestPacer,
  GROQ_MIN_REQUEST_INTERVAL_MS,
  groqRateLimitDelayMs,
  parseGroqRetryAfterMs,
  transcribeBlobWithGroq,
} from "./groq-transcription";

describe("buildGroqTranscriptionForm", () => {
  it("monta verbose_json com timestamps por palavra", () => {
    const form = buildGroqTranscriptionForm(new Blob(["audio"]), "chunk-0.wav");
    expect(form.get("model")).toBe(GROQ_TRANSCRIPTION_MODEL);
    expect(form.get("response_format")).toBe("verbose_json");
    expect(form.get("timestamp_granularities[]")).toBe("word");
    expect((form.get("file") as File).name).toBe("chunk-0.wav");
  });
});

describe("parseGroqTranscriptionResponse", () => {
  it("desloca palavras pelo bloco e limita às bordas", () => {
    const segment = parseGroqTranscriptionResponse(
      {
        text: "olá mundo",
        words: [
          { word: "olá", start: 0.5, end: 1 },
          { word: "mundo", start: 1, end: 99 },
        ],
      },
      60,
      90,
    );
    expect(segment).toEqual({ start: 60.5, end: 90, text: "olá mundo" });
  });
  it("sem palavras usa texto com bordas do bloco; silêncio vira null", () => {
    expect(parseGroqTranscriptionResponse({ text: " fala " }, 10, 40)).toEqual({
      start: 10,
      end: 40,
      text: "fala",
    });
    expect(parseGroqTranscriptionResponse({ text: "", words: [] }, 10, 40)).toBeNull();
    expect(() => parseGroqTranscriptionResponse(null, 0, 30)).toThrow(GroqTranscriptionError);
  });
  it("ignora palavras inválidas", () => {
    const segment = parseGroqTranscriptionResponse(
      {
        words: [
          { word: "", start: 0, end: 1 },
          { word: "ok", start: 2, end: 3 },
          { word: "x", start: 5, end: 4 },
        ],
      },
      0,
      30,
    );
    expect(segment).toEqual({ start: 2, end: 3, text: "ok" });
  });
});

describe("limite da Groq (Passo 59)", () => {
  it("lê retry-after, reset e try again in", () => {
    expect(parseGroqRetryAfterMs({ retryAfter: "12" })).toBe(12_000);
    expect(parseGroqRetryAfterMs({ resetRequests: "1m26.4s" })).toBe(86_400);
    expect(
      parseGroqRetryAfterMs({ providerMessage: "Rate limit reached. Please try again in 7.5s." }),
    ).toBe(7_500);
    expect(parseGroqRetryAfterMs({})).toBeNull();
  });

  it("espera crescente respeitando o tempo sugerido", () => {
    expect(groqRateLimitDelayMs(0, null)).toBe(10_000);
    expect(groqRateLimitDelayMs(1, null)).toBe(20_000);
    expect(groqRateLimitDelayMs(2, null)).toBe(40_000);
    expect(groqRateLimitDelayMs(0, 30_000)).toBe(30_500);
    expect(groqRateLimitDelayMs(9, null)).toBe(60_000);
  });

  it("fila espaça o início dos pedidos em 6,5s (10/min)", async () => {
    const sleeps: number[] = [];
    const pacer = createRequestPacer(GROQ_MIN_REQUEST_INTERVAL_MS, {
      now: () => 0,
      sleep: async (ms) => {
        sleeps.push(ms);
      },
    });
    const waits = await Promise.all([pacer.waitTurn(), pacer.waitTurn(), pacer.waitTurn()]);
    expect(waits).toEqual([0, 6_500, 13_000]);
    expect(sleeps).toEqual([6_500, 13_000]);
  });

  it("429 vira mensagem simples, sem org nem texto cru, com retryAfterMs", async () => {
    const fetcher = vi.fn(async () =>
      Response.json(
        {
          error: {
            message:
              "Rate limit reached for model whisper-large-v3-turbo in organization org_segredo on requests per minute (RPM): Limit 10. Please try again in 9s.",
          },
        },
        { status: 429, headers: { "retry-after": "9" } },
      ),
    );
    const error = await transcribeBlobWithGroq({
      blob: new Blob(["audio"]),
      name: "chunk-150.wav",
      apiKey: "gsk_teste",
      chunkStart: 150,
      chunkEnd: 165,
      fetcher: fetcher as typeof fetch,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GroqTranscriptionError);
    const groqError = error as GroqTranscriptionError;
    expect(groqError.status).toBe(429);
    expect(groqError.retryAfterMs).toBe(9_000);
    expect(groqError.message).toContain("aguardar");
    expect(groqError.message).not.toContain("org_segredo");
    expect(groqError.message).not.toContain("Rate limit reached");
    expect(formatGroqErrorDetails(groqError)).not.toContain("org_segredo");
  });
});

describe("transcribeBlobWithGroq", () => {
  it("envia chave só no cabeçalho para a Groq", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            text: "oi",
            words: [{ word: "oi", start: 1, end: 2 }],
          }),
          { status: 200 },
        ),
    );
    const segment = await transcribeBlobWithGroq({
      blob: new Blob(["a"]),
      name: "chunk-1.wav",
      apiKey: "gsk-segredo",
      chunkStart: 30,
      chunkEnd: 60,
      fetcher: fetcher as typeof fetch,
    });
    expect(segment).toEqual({ start: 31, end: 32, text: "oi" });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(GROQ_TRANSCRIPTION_URL);
    expect(url).not.toContain("gsk-segredo");
    expect((init.headers as Record<string, string>)["Authorization"]).toBe("Bearer gsk-segredo");
  });
  it.each([401, 429, 500])("erro HTTP %s vira mensagem em português sem chave", async (status) => {
    const fetcher = vi.fn(async () => new Response("gsk-segredo detalhe", { status }));
    const promise = transcribeBlobWithGroq({
      blob: new Blob(["a"]),
      name: "c.wav",
      apiKey: "gsk-segredo",
      chunkStart: 0,
      chunkEnd: 30,
      fetcher: fetcher as typeof fetch,
    });
    await expect(promise).rejects.toBeInstanceOf(GroqTranscriptionError);
    await expect(promise).rejects.not.toThrow(/gsk-segredo/);
  });
  it("erro de rede vira mensagem em português", async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      transcribeBlobWithGroq({
        blob: new Blob(["a"]),
        name: "c.wav",
        apiKey: "gsk-x",
        chunkStart: 0,
        chunkEnd: 30,
        fetcher: fetcher as typeof fetch,
      }),
    ).rejects.toThrow(/rede/);
  });
});

describe("describeGroqTranscriptionError", () => {
  it("mapeia status conhecidos", () => {
    expect(describeGroqTranscriptionError(403)).toMatch(/chave/);
    expect(describeGroqTranscriptionError(429)).toMatch(/limite/);
    expect(describeGroqTranscriptionError(null)).toMatch(/rede/);
  });
});


describe("detalhes do erro Groq", () => {
  it("extrai a mensagem do provedor dos formatos conhecidos", () => {
    expect(extractGroqProviderMessage({ error: { message: "rate limit" } })).toBe("rate limit");
    expect(extractGroqProviderMessage({ message: "bad request" })).toBe("bad request");
    expect(extractGroqProviderMessage("texto puro")).toBe("texto puro");
    expect(extractGroqProviderMessage({})).toBeNull();
  });

  it("sanitiza chave e Bearer da mensagem do provedor", () => {
    const sanitized = sanitizeGroqProviderMessage("falhou com gsk-segredo e Bearer abc123", "gsk-segredo");
    expect(sanitized).not.toContain("gsk-segredo");
    expect(sanitized).not.toContain("abc123");
    expect(sanitized).toContain("[chave removida]");
  });

  it("formata detalhes copiáveis com etapa, status e provedor, sem chave", async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ error: { message: "quota gsk-segredo" } }), { status: 429 }));
    const error = await transcribeBlobWithGroq({ blob: new Blob(["a"]), name: "c.wav", apiKey: "gsk-segredo", chunkStart: 30, chunkEnd: 60, fetcher: fetcher as typeof fetch }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(GroqTranscriptionError);
    const details = formatGroqErrorDetails(error as GroqTranscriptionError);
    expect(details).toContain("Etapa: transcrição Groq (trecho 30–60s)");
    expect(details).toContain("Status HTTP: 429");
    expect(details).toContain("Mensagem do provedor: quota [chave removida]");
    expect(details).not.toContain("gsk-segredo");
  });
});
