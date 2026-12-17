import { describe, expect, it } from "vitest";
import { DEFAULT_CLIP_AUDIO_SETTINGS, type TimedWord } from "./clips";
import {
  activeProfanityHits,
  beepGainForVolume,
  censorIntervalsForSegments,
  findProfanityHits,
  isProfanityWord,
  isValidCensorExcluded,
  maskCaptionCues,
  maskProfanityText,
  maskProfanityWord,
  maskTimedWords,
  normalizeProfanityWord,
} from "./profanity";

const word = (text: string, start: number, end = start + 0.4): TimedWord => ({
  word: text,
  start,
  end,
});

describe("detecção de palavrões", () => {
  it("detecta palavrões claros em português", () => {
    for (const text of ["porra", "caralho", "merda", "puta", "foda", "buceta", "cacete", "bosta"]) {
      expect(isProfanityWord(text)).toBe(true);
    }
  });

  it("ignora maiúsculas, acentos e pontuação em volta", () => {
    expect(isProfanityWord("PORRA!")).toBe(true);
    expect(isProfanityWord("cuzão")).toBe(true);
    expect(isProfanityWord("desgraça,")).toBe(true);
    expect(normalizeProfanityWord("Cuzão")).toBe("cuzao");
  });

  it("detecta variações comuns de escrita", () => {
    for (const text of ["pooorra", "p0rra", "c@ralho", "m3rda", "carai", "poha", "pqp", "fudido"]) {
      expect(isProfanityWord(text)).toBe(true);
    }
  });

  it("não censura palavra inocente que só contém as letras", () => {
    for (const text of ["disputa", "reputação", "computador", "escuta", "cuidado", "cuca", "enviado", "mercado", "carro", "pau", "saco", "rola"]) {
      expect(isProfanityWord(text)).toBe(false);
    }
  });

  it("detecta parte hifenizada", () => {
    expect(isProfanityWord("filho-da-puta")).toBe(true);
    expect(maskProfanityWord("filho-da-puta")).toBe("filho-da-p***a");
  });
});

describe("mascaramento", () => {
  it("mascara mantendo primeira e última letra", () => {
    expect(maskProfanityWord("puta")).toBe("p***a");
    expect(maskProfanityWord("porra!")).toBe("p***a!");
    expect(maskProfanityWord("CARALHO")).toBe("C***O");
    expect(maskProfanityWord("cu")).toBe("c***");
    expect(maskProfanityWord("casa")).toBe("casa");
  });

  it("mascara só os palavrões do texto", () => {
    expect(maskProfanityText("que merda de disputa")).toBe("que m***a de disputa");
  });
});

describe("ocorrências na transcrição", () => {
  const words = [word("que", 0), word("porra", 0.5), word("é", 1), word("essa", 1.2), word("merda", 2)];

  it("encontra com tempos, em ordem", () => {
    const hits = findProfanityHits(words);
    expect(hits.map((hit) => [hit.word, hit.start, hit.end])).toEqual([
      ["porra", 0.5, 0.9],
      ["merda", 2, 2.4],
    ]);
  });

  it("respeita ocorrência desmarcada", () => {
    const firstKey = findProfanityHits(words)[0]?.key ?? "";
    const active = activeProfanityHits(words, [firstKey]);
    expect(active.map((hit) => hit.word)).toEqual(["merda"]);
    expect(maskTimedWords(words, [firstKey]).map((item) => item.word)).toEqual([
      "que",
      "porra",
      "é",
      "essa",
      "m***a",
    ]);
  });

  it("ignora palavra sem tempo válido", () => {
    expect(findProfanityHits([word("porra", 2, 2), word("merda", Number.NaN)])).toEqual([]);
  });
});

describe("legenda mascarada", () => {
  it("mascara na legenda só as ocorrências ativas", () => {
    const words = [word("porra", 0.5), word("merda", 2)];
    const hits = activeProfanityHits(words, [findProfanityHits(words)[0]?.key ?? ""]);
    const cues = maskCaptionCues(
      [
        { start: 0, end: 1.5, text: "que porra é essa" },
        { start: 1.5, end: 3, text: "que merda" },
      ],
      hits,
    );
    expect(cues.map((cue) => cue.text)).toEqual(["que porra é essa", "que m***a"]);
  });
});

describe("tempos de censura no export", () => {
  it("converte para o tempo de reprodução do corte", () => {
    const hits = findProfanityHits([word("porra", 12.5, 13)]);
    expect(censorIntervalsForSegments(hits, [{ start: 10, end: 20 }], 0)).toEqual([
      { start: 2.5, end: 3 },
    ]);
  });

  it("desconta trechos removidos pela limpeza", () => {
    const hits = findProfanityHits([word("merda", 15, 15.5)]);
    const segments = [
      { start: 10, end: 12 },
      { start: 14, end: 20 },
    ];
    expect(censorIntervalsForSegments(hits, segments, 0)).toEqual([{ start: 3, end: 3.5 }]);
  });

  it("censura também na repetição do gancho", () => {
    const hits = findProfanityHits([word("porra", 12.5, 13)]);
    const segments = [
      { start: 12, end: 14 },
      { start: 10, end: 20 },
    ];
    expect(censorIntervalsForSegments(hits, segments, 0)).toEqual([
      { start: 0.5, end: 1 },
      { start: 4.5, end: 5 },
    ]);
  });

  it("junta intervalos vizinhos e aplica a margem", () => {
    const hits = findProfanityHits([word("porra", 1, 1.4), word("merda", 1.45, 1.8)]);
    const [interval] = censorIntervalsForSegments(hits, [{ start: 0, end: 10 }]);
    expect(interval?.start).toBeCloseTo(0.96);
    expect(interval?.end).toBeCloseTo(1.84);
  });
});

describe("persistência e volume do apito", () => {
  it("nasce desligada por padrão", () => {
    expect(DEFAULT_CLIP_AUDIO_SETTINGS.censorProfanity).toBeUndefined();
    expect(DEFAULT_CLIP_AUDIO_SETTINGS.censorMode).toBeUndefined();
    expect(DEFAULT_CLIP_AUDIO_SETTINGS.censorExcluded).toBeUndefined();
  });

  it("valida a lista de ocorrências desmarcadas", () => {
    expect(isValidCensorExcluded(["pora@0.50"])).toBe(true);
    expect(isValidCensorExcluded([])).toBe(true);
    expect(isValidCensorExcluded("pora@0.50")).toBe(false);
    expect(isValidCensorExcluded([42])).toBe(false);
    expect(isValidCensorExcluded([""])).toBe(false);
  });

  it("volume do apito acompanha o volume original", () => {
    expect(beepGainForVolume(100)).toBe(0.25);
    expect(beepGainForVolume(50)).toBe(0.125);
    expect(beepGainForVolume(0)).toBe(0);
    expect(beepGainForVolume(200)).toBe(0.25);
  });
});
