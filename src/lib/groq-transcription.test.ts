import { describe, expect, it, vi } from "vitest";

import {
  GROQ_TRANSCRIPTION_MODEL,
  GROQ_TRANSCRIPTION_URL,
  GroqTranscriptionError,
  buildGroqTranscriptionForm,
  describeGroqTranscriptionError, extractGroqProviderMessage, formatGroqErrorDetails, sanitizeGroqProviderMessage,
  parseGroqTranscriptionResponse,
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
