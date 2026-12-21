import { describe, expect, it, vi } from "vitest";
import type { TimedWord } from "./clips";
import {
  buildBrollSuggestionPrompt,
  finalizeBrollSuggestions,
  MAX_BROLL_SUGGESTIONS,
  parseBrollSuggestionsResponse,
  suggestBrollFromSpeech,
  suggestBrollLocally,
} from "./broll-suggestions";

function words(sentence: string, startAt = 10, step = 0.5): TimedWord[] {
  return sentence.split(" ").map((word, index) => ({
    word,
    start: startAt + index * step,
    end: startAt + index * step + step,
  }));
}

const clip = { clipStart: 10, clipEnd: 70 };

describe("suggestBrollLocally", () => {
  it("mapeia palavra falada para tempo e termo de busca pt/en", () => {
    const transcript = words(
      "eu fui à praia bem cedo e depois tomei um café tranquilo em casa",
    );
    const suggestions = suggestBrollLocally(transcript, clip);
    expect(suggestions.map((s) => s.termEn)).toContain("beach");
    expect(suggestions.map((s) => s.termEn)).toContain("coffee");
    const beach = suggestions.find((s) => s.termEn === "beach");
    expect(beach?.start).toBe(11.5);
    expect(beach?.end).toBe(14.5);
    expect(beach?.quote).toContain("praia");
    expect(beach?.termPt).toBe("praia");
    expect(beach?.source).toBe("local");
  });

  it("respeita o limite de sugestões e não sobrepõe sugestões entre si", () => {
    const keywords = ["praia", "carro", "cidade", "rio", "montanha", "festa", "livro", "gato"];
    const transcript = keywords.map((word, index) => ({
      word,
      start: 10 + index * 6,
      end: 10 + index * 6 + 0.5,
    }));
    const suggestions = suggestBrollLocally(transcript, clip);
    expect(suggestions).toHaveLength(MAX_BROLL_SUGGESTIONS);
    for (let i = 1; i < suggestions.length; i += 1) {
      expect(suggestions[i]?.start ?? 0).toBeGreaterThanOrEqual(suggestions[i - 1]?.end ?? 0);
    }
  });

  it("ignora palavras fora do corte e não inventa sem palavra visual", () => {
    const transcript = words("praia praia praia", 0);
    expect(suggestBrollLocally(transcript, clip)).toEqual([]);
    expect(suggestBrollLocally(words("então a gente conversa sobre isso"), clip)).toEqual([]);
  });
});

describe("finalizeBrollSuggestions", () => {
  const transcript = words("a gente foi para a praia naquele dia lindo de sol");

  it("descarta tempo fora do corte e limita a duração a 2–4s", () => {
    const suggestions = finalizeBrollSuggestions(
      [
        { start: 2, duration: 3, quote: "praia", termPt: "praia", termEn: "beach" },
        { start: 12.5, duration: 30, quote: "para a praia", termPt: "praia", termEn: "beach" },
        { start: 20, duration: 0.5, quote: "dia lindo", termPt: "sol", termEn: "sunset sky" },
      ],
      transcript,
      clip,
      "gemini",
    );
    expect(suggestions).toHaveLength(2);
    expect((suggestions[0]?.end ?? 0) - (suggestions[0]?.start ?? 0)).toBe(4);
    expect((suggestions[1]?.end ?? 0) - (suggestions[1]?.start ?? 0)).toBe(2);
  });

  it("troca citação inventada por trecho real da fala perto do tempo", () => {
    const [suggestion] = finalizeBrollSuggestions(
      [{ start: 12.5, duration: 3, quote: "foguete espacial", termPt: "praia", termEn: "beach" }],
      transcript,
      clip,
      "gemini",
    );
    expect(suggestion?.quote).toContain("praia");
    expect(suggestion?.quote).not.toContain("foguete");
  });

  it("marca sobreposição com B-roll existente em vez de esconder", () => {
    const [suggestion] = finalizeBrollSuggestions(
      [{ start: 12.5, duration: 3, quote: "praia", termPt: "praia", termEn: "beach" }],
      transcript,
      { ...clip, existing: [{ start: 11, end: 13 }] },
      "gemini",
    );
    expect(suggestion?.overlapsExisting).toBe(true);
  });

  it("descarta sugestões sobrepostas entre si e sem termo", () => {
    const suggestions = finalizeBrollSuggestions(
      [
        { start: 12.5, duration: 3, quote: "praia", termPt: "praia", termEn: "beach" },
        { start: 13, duration: 3, quote: "praia", termPt: "mar", termEn: "ocean sea" },
        { start: 30, duration: 3, quote: "praia", termPt: "", termEn: "" },
      ],
      transcript,
      clip,
      "gemini",
    );
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.termEn).toBe("beach");
  });
});

describe("parseBrollSuggestionsResponse", () => {
  it("aceita JSON puro e com cerca de código", () => {
    const json = '[{"start":12.5,"duration":3,"quote":"praia","termPt":"praia","termEn":"beach"}]';
    expect(parseBrollSuggestionsResponse(json)).toHaveLength(1);
    expect(parseBrollSuggestionsResponse("```json\n" + json + "\n```")).toHaveLength(1);
    expect(parseBrollSuggestionsResponse("[]")).toEqual([]);
  });

  it("rejeita resposta inválida com erro em português", () => {
    expect(() => parseBrollSuggestionsResponse("sem json aqui")).toThrow(/formato inválido/);
    expect(() => parseBrollSuggestionsResponse("[quebrado")).toThrow(/formato inválido/);
  });
});

describe("suggestBrollFromSpeech", () => {
  const transcript = words("a gente foi para a praia naquele dia lindo");

  it("usa o provedor mockado e valida o retorno da IA", async () => {
    const callText = vi.fn(async (prompt: string) => {
      expect(prompt).toContain("praia");
      expect(prompt).toContain("[12.5]");
      return '[{"start":12.5,"duration":3,"quote":"para a praia","termPt":"praia","termEn":"beach"}]';
    });
    const result = await suggestBrollFromSpeech(transcript, clip, { callText });
    expect(callText).toHaveBeenCalledTimes(1);
    expect(result.source).toBe("gemini");
    expect(result.suggestions[0]).toMatchObject({ start: 12.5, end: 15.5, termEn: "beach" });
  });

  it("sem chave, usa a análise local", async () => {
    const result = await suggestBrollFromSpeech(transcript, clip);
    expect(result.source).toBe("local");
    expect(result.suggestions[0]?.termEn).toBe("beach");
  });

  it("IA indisponível cai para o local com aviso em português", async () => {
    const callText = vi.fn(async () => {
      throw new Error("rede fora");
    });
    const result = await suggestBrollFromSpeech(transcript, clip, { callText });
    expect(result.source).toBe("local");
    expect(result.notice).toMatch(/indisponível/);
    expect(result.suggestions.length).toBeGreaterThan(0);
  });

  it("sem transcrição no corte, erro em português", async () => {
    await expect(suggestBrollFromSpeech([], clip)).rejects.toThrow(/transcrição/);
    await expect(suggestBrollFromSpeech(words("praia", 0), clip)).rejects.toThrow(/transcrição/);
  });

  it("prompt pede JSON com tempo, duração e termos pt/en", () => {
    const prompt = buildBrollSuggestionPrompt(transcript, clip);
    expect(prompt).toContain("termPt");
    expect(prompt).toContain("termEn");
    expect(prompt).toContain("Não invente");
  });
});
