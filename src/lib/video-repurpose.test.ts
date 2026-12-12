import { describe, expect, it, vi } from "vitest";
import {
  buildLocalRepurpose,
  buildRepurposePrompt,
  carouselFileName,
  carouselGeometry,
  chaptersToText,
  deserializeRepurpose,
  drawCarouselCard,
  formatChapterTime,
  generateVideoRepurpose,
  loadStoredRepurpose,
  normalizeChapters,
  parseChapterTime,
  parseChaptersText,
  parseGeminiRepurpose,
  repurposeStorageKey,
  saveStoredRepurpose,
  selectCarouselQuotes,
  serializeRepurpose,
  summaryToText,
  wordsToSegments,
  type RepurposeInput,
} from "./video-repurpose";

const input: RepurposeInput = {
  fileName: "aula.mp4",
  duration: 900,
  clips: [
    {
      title: "O erro que trava o começo",
      hook: "Você está perdendo gente nos primeiros segundos",
      reason: "Gancho direto com promessa clara",
      start: 120,
      end: 165,
      score: 92,
    },
    {
      title: "Como fechar com chamada",
      hook: "Termine pedindo uma ação só",
      reason: "Fechamento acionável",
      start: 600,
      end: 645,
      score: 80,
    },
    {
      title: "Ritmo no meio do vídeo",
      hook: "Corte o silêncio e mantenha o ritmo",
      start: 300,
      end: 340,
      score: 85,
    },
  ],
  segments: [
    { start: 0, end: 30, text: "Hoje vamos falar do começo do vídeo." },
    { start: 120, end: 165, text: "Você está perdendo gente nos primeiros segundos." },
  ],
};

describe("capítulos", () => {
  it("formata tempos no padrão do YouTube", () => {
    expect(formatChapterTime(0)).toBe("00:00");
    expect(formatChapterTime(65)).toBe("01:05");
    expect(formatChapterTime(3725)).toBe("1:02:05");
    expect(formatChapterTime(-5)).toBe("00:00");
  });

  it("lê tempos de volta e recusa formato inválido", () => {
    expect(parseChapterTime("00:00")).toBe(0);
    expect(parseChapterTime("12:34")).toBe(754);
    expect(parseChapterTime("1:02:03")).toBe(3723);
    expect(parseChapterTime("99:99")).toBeNull();
    expect(parseChapterTime("abc")).toBeNull();
  });

  it("ordena, força o primeiro em 00:00 e mantém tempos crescentes", () => {
    const chapters = normalizeChapters(
      [
        { start: 300, title: "Meio" },
        { start: 45, title: "Abertura" },
        { start: 50, title: "Perto demais" },
        { start: 300, title: "Duplicado" },
      ],
      900,
    );
    expect(chapters[0]).toEqual({ start: 0, title: "Abertura" });
    for (let i = 1; i < chapters.length; i += 1) {
      expect(chapters[i]!.start).toBeGreaterThan(chapters[i - 1]!.start);
    }
  });

  it("descarta capítulos além da duração e títulos vazios", () => {
    const chapters = normalizeChapters(
      [
        { start: 0, title: "Introdução" },
        { start: 5000, title: "Fora do vídeo" },
        { start: 100, title: "  " },
      ],
      900,
    );
    expect(chapters).toEqual([{ start: 0, title: "Introdução" }]);
  });

  it("gera o texto copiável e relê o texto editado", () => {
    const text = chaptersToText([
      { start: 0, title: "Introdução" },
      { start: 754, title: "O ponto principal" },
    ]);
    expect(text).toBe("00:00 Introdução\n12:34 O ponto principal");
    expect(parseChaptersText(`lixo\n${text}\n01:00 - Extra`)).toEqual([
      { start: 0, title: "Introdução" },
      { start: 60, title: "Extra" },
      { start: 754, title: "O ponto principal" },
    ]);
  });

  it("sem capítulos válidos, sobra a introdução em 00:00", () => {
    expect(normalizeChapters([])).toEqual([{ start: 0, title: "Introdução" }]);
  });
});

describe("montagem local de reserva", () => {
  it("monta capítulos, resumo, pontos e frases dos cortes existentes", () => {
    const repurpose = buildLocalRepurpose(input, new Date("2026-12-12T12:00:00Z"));
    expect(repurpose.source).toBe("local");
    expect(repurpose.chapters[0]).toEqual({ start: 0, title: "Introdução" });
    expect(repurpose.chapters.map((chapter) => chapter.start)).toEqual([0, 120, 300, 600]);
    expect(repurpose.summary).toContain("montado localmente");
    expect(repurpose.keyPoints).toContain("Gancho direto com promessa clara");
    expect(repurpose.quotes.length).toBeGreaterThan(0);
    expect(repurpose.generatedAt).toBe("2026-12-12T12:00:00.000Z");
  });

  it("sem cortes, avisa honestamente em vez de inventar", () => {
    const repurpose = buildLocalRepurpose({ clips: [], segments: [] });
    expect(repurpose.summary).toContain("Ainda não há cortes");
    expect(repurpose.quotes).toEqual([]);
  });

  it("texto do resumo traz os pontos principais em tópicos", () => {
    const text = summaryToText({ summary: "Resumo.", keyPoints: ["Um", "Dois"] });
    expect(text).toBe("Resumo.\n\nPontos principais:\n- Um\n- Dois");
  });
});

describe("frases do carrossel", () => {
  it("prioriza ganchos dos cortes melhor avaliados, sem repetir", () => {
    const quotes = selectCarouselQuotes([
      ...input.clips,
      { title: "Repetido", hook: "Você está perdendo gente nos primeiros segundos", start: 10, end: 20, score: 99 },
    ]);
    const texts = quotes.map((quote) => quote.text);
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts).toContain("Você está perdendo gente nos primeiros segundos");
    const starts = quotes.map((quote) => quote.start ?? 0);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it("respeita o limite de cartões e descarta frases curtas demais", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      title: `Tema número ${i} do vídeo`,
      hook: `Frase forte número ${i} aqui`,
      start: i * 60,
      end: i * 60 + 30,
      score: i,
    }));
    expect(selectCarouselQuotes(many)).toHaveLength(8);
    expect(selectCarouselQuotes([{ title: "Oi", start: 0, end: 5 }])).toEqual([]);
  });
});

describe("resposta da IA", () => {
  const valid = JSON.stringify({
    chapters: [
      { start: 30, title: "Abertura" },
      { start: 120, title: "O erro do começo" },
    ],
    summary: "Um resumo curto e fiel do vídeo inteiro para a descrição.",
    keyPoints: ["Começo forte", "Ritmo", "Começo forte"],
    quotes: [{ text: "Você está perdendo gente nos primeiros segundos", start: 120 }],
  });

  it("valida, normaliza capítulos e dedupe pontos", () => {
    const repurpose = parseGeminiRepurpose(`\`\`\`json\n${valid}\n\`\`\``, input);
    expect(repurpose.source).toBe("gemini");
    expect(repurpose.chapters[0]!.start).toBe(0);
    expect(repurpose.keyPoints).toEqual(["Começo forte", "Ritmo"]);
    expect(repurpose.quotes[0]!.start).toBe(120);
  });

  it("recusa resposta fora do formato com erro em português", () => {
    expect(() => parseGeminiRepurpose("sem json", input)).toThrow(/formato inesperado/);
    expect(() => parseGeminiRepurpose("{quebrado", input)).toThrow(/formato inesperado/);
    expect(() =>
      parseGeminiRepurpose(JSON.stringify({ chapters: [], summary: "x" }), input),
    ).toThrow(/incompletos/);
  });

  it("prompt manda usar só a transcrição e traz tempos", () => {
    const prompt = buildRepurposePrompt(input);
    expect(prompt).toContain("Não invente");
    expect(prompt).toContain("[02:00]");
    expect(prompt).toContain("O erro que trava o começo");
  });
});

describe("geração", () => {
  it("sem chave, gera local e avisa o caminho usado", async () => {
    const fetchImpl = vi.fn();
    const { repurpose, notice } = await generateVideoRepurpose(input, {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(repurpose.source).toBe("local");
    expect(notice).toContain("localmente");
  });

  it("com chave, chama o Gemini do usuário (mockado) e valida", async () => {
    const fetchImpl = vi.fn(async (..._args: unknown[]) => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    chapters: [{ start: 0, title: "Introdução" }],
                    summary: "Resumo fiel gerado a partir da transcrição do vídeo.",
                    keyPoints: ["Começo forte"],
                    quotes: [{ text: "Termine pedindo uma ação só", start: 600 }],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }));
    const { repurpose, notice } = await generateVideoRepurpose(input, {
      apiKey: "chave-do-usuario",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String(fetchImpl.mock.calls[0]?.[0])).toContain("generativelanguage.googleapis.com");
    expect(repurpose.source).toBe("gemini");
    expect(notice).toContain("sua chave Gemini");
  });

  it("chave recusada e falha de rede viram erro em português", async () => {
    const refused = vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) }));
    await expect(
      generateVideoRepurpose(input, {
        apiKey: "x",
        fetchImpl: refused as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/chave Gemini foi recusada/);
    const offline = vi.fn(async () => {
      throw new Error("offline");
    });
    await expect(
      generateVideoRepurpose(input, {
        apiKey: "x",
        fetchImpl: offline as unknown as typeof fetch,
      }),
    ).rejects.toThrow(/Não consegui falar com o Gemini/);
  });
});

describe("persistência junto do projeto", () => {
  it("salva e reabre sem rede, com chave por projeto", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };
    const repurpose = buildLocalRepurpose(input);
    expect(saveStoredRepurpose("projeto-1", repurpose, storage)).toBe(true);
    expect(store.has(repurposeStorageKey("projeto-1"))).toBe(true);
    expect(loadStoredRepurpose("projeto-1", storage)).toEqual(repurpose);
    expect(loadStoredRepurpose("outro", storage)).toBeNull();
  });

  it("dado corrompido não quebra a reabertura", () => {
    expect(deserializeRepurpose("não é json")).toBeNull();
    expect(deserializeRepurpose(null)).toBeNull();
    const repurpose = buildLocalRepurpose(input);
    expect(deserializeRepurpose(serializeRepurpose(repurpose))).toEqual(repurpose);
  });
});

describe("carrossel 1080x1350", () => {
  it("geometria é 4:5 e a fonte diminui para frases longas", () => {
    const short = carouselGeometry(40);
    const long = carouselGeometry(140);
    expect(short.width).toBe(1080);
    expect(short.height).toBe(1350);
    expect(short.width / short.height).toBeCloseTo(4 / 5);
    expect(long.fontSize).toBeLessThan(short.fontSize);
    expect(short.contentWidth).toBe(short.width - short.padding * 2);
    expect(carouselFileName(0)).toBe("carrossel-frase-01.png");
    expect(carouselFileName(7)).toBe("carrossel-frase-08.png");
  });

  it("desenha fundo, frase e rodapé dentro do cartão", () => {
    const fillText = vi.fn();
    const fillRect = vi.fn();
    const gradient = { addColorStop: vi.fn() };
    const ctx = {
      fillStyle: "",
      font: "",
      textAlign: "",
      textBaseline: "",
      fillRect,
      fillText,
      measureText: (value: string) => ({ width: value.length * 10 }),
      createLinearGradient: () => gradient,
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
    };
    drawCarouselCard(
      ctx as never,
      { text: "Você está perdendo gente nos primeiros segundos", start: 120 },
      0,
      3,
    );
    expect(fillRect).toHaveBeenCalledWith(0, 0, 1080, 1350);
    const drawn = fillText.mock.calls.map((call) => String(call[0]));
    expect(drawn[0]).toBe("FRASE 1 DE 3");
    expect(drawn.join(" ")).toContain("perdendo gente");
    expect(drawn[drawn.length - 1]).toContain("02:00");
    for (const call of fillText.mock.calls) {
      expect(Number(call[1])).toBeGreaterThanOrEqual(0);
      expect(Number(call[2])).toBeLessThan(1350);
    }
  });

  it("agrupa palavras com tempos em trechos", () => {
    const segments = wordsToSegments(
      [
        { word: "Olá", start: 0, end: 0.4 },
        { word: "mundo", start: 0.5, end: 0.9 },
        { word: "inteiro", start: 1, end: 1.4 },
      ],
      12,
    );
    expect(segments[0]).toEqual({ start: 0, end: 0.9, text: "Olá mundo" });
    expect(segments[1]!.text).toBe("inteiro");
  });
});
