import type { CaptionCue, TimedWord } from "./clips";

/**
 * Censura automática de palavrões (Premium).
 *
 * Lógica pura: detecção por palavra inteira na transcrição (com tempos por
 * palavra), mascaramento para legenda/SRT e conversão dos tempos da palavra
 * para intervalos de reprodução do export (respeitando gancho e limpeza).
 * A lista é conservadora de propósito: só palavrões claros em português, sem
 * termos ambíguos do dia a dia ("pau", "saco", "rola", "pica"...) e sem
 * censurar palavra inocente que só contém as letras ("disputa", "escuta",
 * "cuidado", "enviado"...), porque a correspondência é sempre da palavra
 * inteira normalizada.
 */

export type CensorMode = "beep" | "silence";

export type ProfanityHit = {
  /** Palavra como aparece na transcrição. */
  word: string;
  /** Forma normalizada usada na detecção. */
  normalized: string;
  /** Início no vídeo original, em segundos. */
  start: number;
  /** Fim no vídeo original, em segundos. */
  end: number;
  /** Chave estável da ocorrência (para desmarcar falso positivo). */
  key: string;
};

export type CensorInterval = { start: number; end: number };

/** Palavrões claros (forma base, sem acento). Variações são normalizadas. */
const PROFANITY_BASE = [
  "porra", "porras", "poha", "prr", "pqp",
  "caralho", "caralhos", "caralio", "carai", "krl", "crlh",
  "merda", "merdas",
  "puta", "putas", "putaria", "fdp",
  "foda", "fodas", "foder", "fode", "fodeu", "fodido", "fodida", "fodidos", "fodidas", "fodendo",
  "fuder", "fudeu", "fudido", "fudida", "fudendo",
  "buceta", "bucetas", "xoxota", "xereca", "xereka",
  "cu", "cuzao", "cuzona", "pnc",
  "cacete", "caceta", "piroca",
  "arrombado", "arrombada",
  "bosta", "bostas",
  "corno", "corna",
  "vagabunda", "vagabundo",
  "viado", "bicha", "traveco",
  "desgraca", "desgracado", "desgracada",
  "vsf", "vtnc", "tnc", "tmnc",
];

/**
 * Normaliza para comparação: minúsculas, sem acentos, grafias comuns de
 * internet (p0rra, c@ralho, m3rda) e letras repetidas/esticadas (pooorra)
 * viram a forma base. Pontuação em volta é descartada.
 */
export function normalizeProfanityWord(word: string): string {
  return word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[@4]/g, "a")
    .replace(/0/g, "o")
    .replace(/3/g, "e")
    .replace(/[1!|]/g, "i")
    .replace(/[$5]/g, "s")
    .replace(/7/g, "t")
    .replace(/[^a-z]/g, "")
    .replace(/(.)\1+/g, "$1");
}

const PROFANITY = new Set(PROFANITY_BASE.map(normalizeProfanityWord));

/** Verdadeiro só se a palavra inteira (ou parte hifenizada) é palavrão. */
export function isProfanityWord(word: string): boolean {
  if (!word) return false;
  return word
    .split(/[-_/]+/)
    .some((part) => PROFANITY.has(normalizeProfanityWord(part)));
}

function maskPart(part: string): string {
  const match = part.match(/^([^A-Za-zÀ-ÿ0-9@$]*)(.*?)([^A-Za-zÀ-ÿ0-9@$]*)$/);
  if (!match) return part;
  const [, before = "", core = "", after = ""] = match;
  if (core.length <= 2) return `${before}${core.charAt(0)}***${after}`;
  return `${before}${core.charAt(0)}***${core.charAt(core.length - 1)}${after}`;
}

/** Mascara uma palavra: "puta" vira "p***a", "porra!" vira "p***a!". */
export function maskProfanityWord(word: string): string {
  if (!isProfanityWord(word)) return word;
  return word
    .split(/([-_/]+)/)
    .map((part) => (PROFANITY.has(normalizeProfanityWord(part)) ? maskPart(part) : part))
    .join("");
}

/** Mascara todos os palavrões de um texto, palavra por palavra. */
export function maskProfanityText(text: string): string {
  return text.replace(/\S+/g, (token) => maskProfanityWord(token));
}

/** Chave estável de uma ocorrência, persistida ao desmarcar falso positivo. */
export function profanityHitKey(word: string, start: number): string {
  return `${normalizeProfanityWord(word)}@${start.toFixed(2)}`;
}

/** Todos os palavrões das palavras com tempo, em ordem de aparição. */
export function findProfanityHits(words: readonly TimedWord[]): ProfanityHit[] {
  const hits: ProfanityHit[] = [];
  for (const word of words) {
    if (!Number.isFinite(word.start) || !Number.isFinite(word.end) || word.end <= word.start) continue;
    if (!isProfanityWord(word.word)) continue;
    hits.push({
      word: word.word,
      normalized: normalizeProfanityWord(word.word),
      start: word.start,
      end: word.end,
      key: profanityHitKey(word.word, word.start),
    });
  }
  return hits.sort((a, b) => a.start - b.start);
}

/** Palavrões que serão censurados de fato (sem os desmarcados pelo usuário). */
export function activeProfanityHits(
  words: readonly TimedWord[],
  excluded: readonly string[] | undefined,
): ProfanityHit[] {
  const excludedSet = new Set(excluded ?? []);
  return findProfanityHits(words).filter((hit) => !excludedSet.has(hit.key));
}

/** Cópia das palavras com os palavrões ativos mascarados (legenda karaokê). */
export function maskTimedWords(
  words: readonly TimedWord[],
  excluded: readonly string[] | undefined,
): TimedWord[] {
  const activeKeys = new Set(activeProfanityHits(words, excluded).map((hit) => hit.key));
  return words.map((word) =>
    activeKeys.has(profanityHitKey(word.word, word.start))
      ? { ...word, word: maskProfanityWord(word.word) }
      : word,
  );
}

/**
 * Cópia das legendas com os palavrões ativos mascarados. Cada ocorrência
 * ativa mascara um token da legenda que a contém, então desmarcar um falso
 * positivo também libera a palavra na legenda desenhada e no SRT.
 */
export function maskCaptionCues(
  cues: readonly CaptionCue[],
  hits: readonly ProfanityHit[],
): CaptionCue[] {
  if (hits.length === 0) return cues.map((cue) => ({ ...cue }));
  const pending = [...hits].sort((a, b) => a.start - b.start);
  return cues.map((cue) => {
    const overlapping = pending.filter((hit) => hit.start < cue.end && hit.end > cue.start);
    if (overlapping.length === 0) return { ...cue };
    const remaining = [...overlapping];
    const text = cue.text.replace(/\S+/g, (token) => {
      if (remaining.length === 0 || !isProfanityWord(token)) return token;
      const normalized = normalizeProfanityWord(token);
      const index = remaining.findIndex((hit) => hit.normalized === normalized);
      remaining.splice(index >= 0 ? index : 0, 1);
      return maskProfanityWord(token);
    });
    return { ...cue, text };
  });
}

/**
 * Converte os tempos das palavras (vídeo original) para intervalos de
 * reprodução do export, seguindo os segmentos na ordem em que são exibidos
 * (gancho primeiro, depois o corte com os trechos de limpeza removidos).
 * Uma palavra repetida pelo gancho gera um intervalo em cada exibição.
 */
export function censorIntervalsForSegments(
  hits: readonly ProfanityHit[],
  segments: readonly { start: number; end: number }[],
  padSeconds = 0.04,
): CensorInterval[] {
  const intervals: CensorInterval[] = [];
  let offset = 0;
  for (const segment of segments) {
    const duration = Math.max(0, segment.end - segment.start);
    for (const hit of hits) {
      const start = Math.max(hit.start, segment.start);
      const end = Math.min(hit.end, segment.end);
      if (end <= start) continue;
      intervals.push({
        start: Math.max(0, offset + (start - segment.start) - padSeconds),
        end: offset + (end - segment.start) + padSeconds,
      });
    }
    offset += duration;
  }
  intervals.sort((a, b) => a.start - b.start);
  const merged: CensorInterval[] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end + 0.02) {
      last.end = Math.max(last.end, interval.end);
    } else {
      merged.push({ ...interval });
    }
  }
  return merged;
}

/** Volume do apito coerente com o volume do áudio original (0 a 100). */
export function beepGainForVolume(originalVolume: number): number {
  if (!Number.isFinite(originalVolume)) return 0.25;
  return (Math.min(100, Math.max(0, originalVolume)) / 100) * 0.25;
}

/** Valida a lista persistida de ocorrências desmarcadas. */
export function isValidCensorExcluded(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 500 &&
    value.every((item) => typeof item === "string" && item.length > 0 && item.length <= 80)
  );
}
