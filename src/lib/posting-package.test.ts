import { describe, expect, it, vi } from "vitest";
import {
  POSTING_PLATFORMS,
  POSTING_PLATFORM_SPECS,
  buildLocalPostingPackage,
  buildPostingPackagePrompt,
  describePostingPackageError,
  formatPostingEntryForCopy,
  generatePostingPackage,
  loadPostingPackage,
  normalizeHashtags,
  normalizePostingEntry,
  parsePostingPackageResponse,
  parseStoredPostingPackage,
  postingPackageStorageKey,
  savePostingPackage,
  serializePostingPackage,
  truncateToLimit,
  type PostingPackageSource,
} from "./posting-package";

const source: PostingPackageSource = {
  title: "O erro que trava o seu vídeo",
  hook: "Você está perdendo gente nos primeiros segundos",
  reason: "Gancho direto com promessa clara",
  hashtags: ["#cortes", "#video", "#dicas"],
  transcript:
    "Você está perdendo gente nos primeiros segundos porque o começo do vídeo não diz o que a pessoa vai ganhar assistindo até o fim.",
};

describe("limites por plataforma", () => {
  it("trunca sem passar do limite e sem partir a palavra", () => {
    const text = "palavra ".repeat(40).trim();
    const cut = truncateToLimit(text, 100);
    expect(cut.length).toBeLessThanOrEqual(100);
    expect(cut.endsWith("palavra")).toBe(true);
    expect(truncateToLimit("  a   b  ", 10)).toBe("a b");
    expect(truncateToLimit("abc", 0)).toBe("");
  });

  it("normaliza hashtags com dedupe, pontuação e limite", () => {
    expect(normalizeHashtags(["cortes", "#Cortes", "#vídeo!", ""], 8)).toEqual([
      "#cortes",
      "#vídeo",
    ]);
    expect(normalizeHashtags("#a #b, #c", 2)).toEqual(["#a", "#b"]);
  });

  it("aplica título, descrição, hashtags e fixado de cada plataforma", () => {
    const long = "texto longo ".repeat(400);
    const manyTags = Array.from({ length: 30 }, (_, i) => `#tag${i}`);
    for (const spec of POSTING_PLATFORMS) {
      const entry = normalizePostingEntry(spec.id, {
        title: long,
        description: long,
        hashtags: manyTags,
        pinnedComment: long,
      });
      expect(entry.title.length).toBeLessThanOrEqual(spec.titleLimit);
      expect(entry.description.length).toBeLessThanOrEqual(spec.descriptionLimit);
      expect(entry.hashtags.length).toBeLessThanOrEqual(spec.hashtagLimit);
      expect(entry.pinnedComment.length).toBeLessThanOrEqual(spec.pinnedCommentLimit);
    }
    expect(POSTING_PLATFORM_SPECS.shorts.titleLimit).toBe(100);
  });

  it("garante #Shorts no YouTube Shorts mesmo com hashtags cheias", () => {
    const entry = normalizePostingEntry("shorts", {
      title: "Título",
      description: "Descrição",
      hashtags: ["#a", "#b", "#c", "#d", "#e"],
      pinnedComment: "Comenta aqui",
    });
    expect(entry.hashtags).toContain("#Shorts");
    expect(entry.hashtags.length).toBeLessThanOrEqual(5);
  });
});

describe("pacote local de reserva", () => {
  it("monta as três plataformas só com o que o corte já tem", () => {
    const pkg = buildLocalPostingPackage(source);
    expect(pkg.tiktok.title).toBe(source.hook);
    expect(pkg.reels.title).toBe(source.title);
    expect(pkg.shorts.title).toBe(source.title);
    expect(pkg.reels.description).toContain(source.hook);
    expect(pkg.tiktok.hashtags).toEqual(["#cortes", "#video", "#dicas"]);
    expect(pkg.shorts.hashtags).toContain("#Shorts");
    expect(pkg.tiktok.pinnedComment).not.toBe("");
  });

  it("usa trecho da transcrição quando não há gancho nem motivo", () => {
    const pkg = buildLocalPostingPackage({
      title: "",
      hook: "",
      hashtags: [],
      transcript: "A fala do corte aparece aqui na descrição.",
    });
    expect(pkg.reels.description).toContain("A fala do corte");
    expect(pkg.shorts.title).not.toBe("");
  });

  it("formata o copiar tudo com fixado rotulado", () => {
    const text = formatPostingEntryForCopy(buildLocalPostingPackage(source).reels);
    expect(text).toContain(source.title);
    expect(text).toContain("#cortes");
    expect(text).toContain("Comentário fixado:");
  });
});

describe("resposta da IA", () => {
  it("faz parsing, valida e aplica os limites", () => {
    const payload = {
      tiktok: {
        title: "Legenda do TikTok",
        description: "Descrição curta",
        hashtags: ["cortes", "#cortes", "#dicas"],
        pinnedComment: "Você já fez isso?",
      },
      reels: { title: "Legenda do Reels", description: "", hashtags: [], pinnedComment: "" },
      shorts: {
        title: "t".repeat(200),
        description: "Descrição do Shorts",
        hashtags: ["#cortes"],
        pinnedComment: "Comenta",
      },
    };
    const pkg = parsePostingPackageResponse("```json\n" + JSON.stringify(payload) + "\n```");
    expect(pkg?.tiktok.hashtags).toEqual(["#cortes", "#dicas"]);
    expect(pkg?.shorts.title.length).toBeLessThanOrEqual(100);
    expect(pkg?.shorts.hashtags).toContain("#Shorts");
  });

  it("rejeita resposta sem JSON, incompleta ou sem título", () => {
    expect(parsePostingPackageResponse("sem json")).toBeNull();
    expect(parsePostingPackageResponse("{\"tiktok\":{}}")).toBeNull();
    const empty = {
      tiktok: { title: "", description: "", hashtags: [], pinnedComment: "" },
      reels: { title: "Oi", description: "", hashtags: [], pinnedComment: "" },
      shorts: { title: "Oi", description: "", hashtags: [], pinnedComment: "" },
    };
    expect(parsePostingPackageResponse(JSON.stringify(empty))).toBeNull();
  });

  it("o prompt manda não inventar fato e traz os limites", () => {
    const prompt = buildPostingPackagePrompt(source);
    expect(prompt).toContain("Não invente fato");
    expect(prompt).toContain("100 caracteres");
    expect(prompt).toContain(source.transcript);
  });
});

describe("geração com provedor mockado", () => {
  function geminiResponse(text: string, ok = true, status = 200): Response {
    return {
      ok,
      status,
      json: async () => ({ candidates: [{ content: { parts: [{ text }] } }] }),
    } as Response;
  }

  it("sem chave, devolve pacote local com aviso honesto", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const result = await generatePostingPackage({ apiKey: null, source, fetcher });
    expect(result.source).toBe("local");
    expect(result.notice).toContain("chave Gemini");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("com chave, chama o Gemini com a chave no cabeçalho", async () => {
    const aiPackage = buildLocalPostingPackage(source);
    const fetcher = vi.fn<typeof fetch>(async () =>
      geminiResponse(JSON.stringify(aiPackage)),
    );
    const result = await generatePostingPackage({ apiKey: "chave-teste", source, fetcher });
    expect(result.source).toBe("gemini");
    expect(result.package.reels.title).toBe(source.title);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(String(url)).toContain("generativelanguage.googleapis.com");
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("chave-teste");
  });

  it("em erro do provedor, cai para o local com erro em português", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => geminiResponse("", false, 429));
    const result = await generatePostingPackage({ apiKey: "chave-teste", source, fetcher });
    expect(result.source).toBe("local");
    expect(result.notice).toContain("limite de uso");
    expect(result.package.tiktok.title).toBe(source.hook);
  });

  it("descreve os erros em português", () => {
    expect(describePostingPackageError(403)).toContain("chave");
    expect(describePostingPackageError(500)).toContain("indisponível");
    expect(describePostingPackageError(null)).toContain("conexão");
  });
});

describe("persistência local", () => {
  it("salva e reabre o pacote junto do corte", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
    const pkg = buildLocalPostingPackage(source);
    expect(savePostingPackage(storage, "corte-1", pkg)).toBe(true);
    expect(store.has(postingPackageStorageKey("corte-1"))).toBe(true);
    expect(loadPostingPackage(storage, "corte-1")).toEqual(pkg);
    expect(loadPostingPackage(storage, "outro-corte")).toBeNull();
  });

  it("ignora conteúdo corrompido e aceita o formato serializado", () => {
    const pkg = buildLocalPostingPackage(source);
    expect(parseStoredPostingPackage(serializePostingPackage(pkg, "2026-12-12T00:00:00Z"))).toEqual(
      pkg,
    );
    expect(parseStoredPostingPackage("não é json")).toBeNull();
    expect(parseStoredPostingPackage(null)).toBeNull();
    const broken = {
      getItem: () => {
        throw new Error("sem acesso");
      },
      setItem: () => {
        throw new Error("sem acesso");
      },
    };
    expect(loadPostingPackage(broken, "corte-1")).toBeNull();
    expect(savePostingPackage(broken, "corte-1", pkg)).toBe(false);
  });
});
