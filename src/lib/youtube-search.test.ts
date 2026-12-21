import { describe, expect, it, vi } from "vitest";
import {
  buildYouTubeSearchPageUrl,
  extractYtInitialData,
  getYouTubeSearchErrorMessage,
  mapYouTubeSearchHttpError,
  normalizeYouTubeSearchQuery,
  normalizeYouTubeSearchResults,
  parseYouTubeSearchHtml,
  parseYouTubeSearchResults,
  searchYouTubeIdeas,
  YouTubeSearchError,
} from "./youtube-search";

const renderer = (videoId: string, title: string) => ({
  videoRenderer: {
    videoId,
    title: { runs: [{ text: title }] },
    ownerText: { runs: [{ text: "Canal Teste" }] },
    lengthText: { simpleText: "12:34" },
    viewCountText: { simpleText: "1,2 mil visualizações" },
    publishedTimeText: { simpleText: "há 2 dias" },
    thumbnail: {
      thumbnails: [
        { url: `https://i.ytimg.com/vi/${videoId}/default.jpg`, width: 120 },
        { url: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, width: 480 },
        { url: "https://example.com/invalida.jpg", width: 999 },
      ],
    },
  },
});

const sampleData = {
  contents: {
    sectionListRenderer: {
      contents: [
        {
          itemSectionRenderer: {
            contents: [
              renderer("abcdefghijk", "Como fazer cortes virais"),
              renderer("abcdefghijk", "Duplicado deve sair"),
              renderer("12345678901", "Ideias de podcast"),
              { videoRenderer: { videoId: "curto", title: { simpleText: "Inválido" } } },
              { channelRenderer: { title: { simpleText: "Não é vídeo" } } },
            ],
          },
        },
      ],
    },
  },
};

const sampleHtml = `<html><script>var ytInitialData = ${JSON.stringify(sampleData)};</script></html>`;

describe("normalizeYouTubeSearchQuery", () => {
  it("limpa espaços e limita o tamanho", () => {
    expect(normalizeYouTubeSearchQuery("  cortes   virais  ")).toBe("cortes virais");
    expect(normalizeYouTubeSearchQuery("a".repeat(200))).toHaveLength(120);
    expect(normalizeYouTubeSearchQuery("   ")).toBe("");
  });
});

describe("buildYouTubeSearchPageUrl", () => {
  it("monta a consulta pública codificada em pt-BR", () => {
    expect(buildYouTubeSearchPageUrl("cortes virais & podcast")).toBe(
      "https://www.youtube.com/results?search_query=cortes%20virais%20%26%20podcast&hl=pt-BR&gl=BR",
    );
  });
});

describe("parseYouTubeSearchResults", () => {
  it("normaliza título, canal, miniatura, duração e visualizações", () => {
    const results = parseYouTubeSearchResults(sampleData);
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      id: "abcdefghijk",
      title: "Como fazer cortes virais",
      channel: "Canal Teste",
      url: "https://www.youtube.com/watch?v=abcdefghijk",
      thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
      durationLabel: "12:34",
      viewCountLabel: "1,2 mil visualizações",
      publishedLabel: "há 2 dias",
    });
  });

  it("respeita o limite e ignora dados inválidos", () => {
    expect(parseYouTubeSearchResults(sampleData, 1)).toHaveLength(1);
    expect(parseYouTubeSearchResults(null)).toEqual([]);
    expect(parseYouTubeSearchResults({ contents: [] })).toEqual([]);
  });
});

describe("extractYtInitialData e parseYouTubeSearchHtml", () => {
  it("extrai o JSON mesmo com chaves dentro de textos", () => {
    const html = '<script>var ytInitialData = {"a":"} fim"};</script>';
    expect(extractYtInitialData(html)).toEqual({ a: "} fim" });
    expect(parseYouTubeSearchHtml(sampleHtml)).toHaveLength(2);
  });

  it("devolve null sem o bloco esperado", () => {
    expect(extractYtInitialData("<html>consentimento</html>")).toBeNull();
    expect(parseYouTubeSearchHtml("<html></html>")).toBeNull();
  });
});

describe("normalizeYouTubeSearchResults", () => {
  it("valida a resposta do servidor e reconstrói link e miniatura", () => {
    const results = normalizeYouTubeSearchResults({
      results: [
        {
          id: "abcdefghijk",
          title: " Título ",
          channel: " Canal ",
          url: "https://example.com/nao-usar",
          thumbnailUrl: "https://example.com/nao-usar.jpg",
          durationLabel: " 1:00 ",
        },
        { id: "abcdefghijk", title: "Duplicado" },
        { id: "invalido", title: "Sai" },
        { id: "12345678901", title: "" },
      ],
    });
    expect(results).toEqual([
      {
        id: "abcdefghijk",
        title: "Título",
        channel: "Canal",
        url: "https://www.youtube.com/watch?v=abcdefghijk",
        thumbnailUrl: "https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg",
        durationLabel: "1:00",
      },
    ]);
    expect(normalizeYouTubeSearchResults({})).toEqual([]);
  });
});

describe("erros em português", () => {
  it("mapeia limite e indisponibilidade", () => {
    expect(mapYouTubeSearchHttpError(429).status).toBe(429);
    expect(mapYouTubeSearchHttpError(429).message).toContain("limitou");
    expect(mapYouTubeSearchHttpError(403).status).toBe(502);
    expect(mapYouTubeSearchHttpError(403).message).toContain("indisponível");
  });

  it("prioriza a mensagem do servidor", () => {
    expect(getYouTubeSearchErrorMessage({ error: "Mensagem própria" }, 502)).toBe(
      "Mensagem própria",
    );
    expect(getYouTubeSearchErrorMessage({}, 400)).toContain("Digite um tema");
  });
});

describe("searchYouTubeIdeas com fonte mockada", () => {
  it("busca sem chamada real e devolve só os campos da grade", async () => {
    const fetcher = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => sampleHtml,
    }));
    const outcome = await searchYouTubeIdeas("  cortes virais ", fetcher);
    expect(fetcher).toHaveBeenCalledWith(
      "https://www.youtube.com/results?search_query=cortes%20virais&hl=pt-BR&gl=BR",
    );
    expect(outcome.query).toBe("cortes virais");
    expect(outcome.results).toHaveLength(2);
  });

  it("recusa busca vazia sem chamar a fonte", async () => {
    const fetcher = vi.fn();
    await expect(searchYouTubeIdeas("   ", fetcher)).rejects.toMatchObject({
      name: "YouTubeSearchError",
      status: 400,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("mapeia limite, falha de rede e página sem resultados estruturados", async () => {
    await expect(
      searchYouTubeIdeas("tema", async () => ({
        ok: false,
        status: 429,
        text: async () => "",
      })),
    ).rejects.toBeInstanceOf(YouTubeSearchError);
    await expect(
      searchYouTubeIdeas("tema", async () => {
        throw new Error("rede");
      }),
    ).rejects.toMatchObject({ status: 502 });
    await expect(
      searchYouTubeIdeas("tema", async () => ({
        ok: true,
        status: 200,
        text: async () => "<html>bloqueio</html>",
      })),
    ).rejects.toMatchObject({ status: 502 });
  });

  it("sem vídeos devolve lista vazia", async () => {
    const outcome = await searchYouTubeIdeas("tema raro", async () => ({
      ok: true,
      status: 200,
      text: async () => "<script>var ytInitialData = {\"contents\":[]};</script>",
    }));
    expect(outcome.results).toEqual([]);
  });
});
