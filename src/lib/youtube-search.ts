// Busca de ideias no YouTube (Passo 27): só metadados públicos de
// referência (título, canal, miniatura, link). Nada de baixar vídeo.
// A rota atual de análise usa o Gemini e não serve para buscar; sem
// chave da YouTube Data API no servidor, a fonte é a página pública de
// resultados, consultada pelo servidor e reduzida aos campos da grade.
// Se a fonte falhar, a tela mostra o erro e mantém o link externo.

export const YOUTUBE_SEARCH_MAX_QUERY_LENGTH = 120;
export const YOUTUBE_SEARCH_RESULT_LIMIT = 12;

export type YouTubeSearchResult = {
  id: string;
  title: string;
  channel: string;
  url: string;
  thumbnailUrl: string;
  durationLabel?: string;
  viewCountLabel?: string;
  publishedLabel?: string;
};

export class YouTubeSearchError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "YouTubeSearchError";
    this.status = status;
  }
}

export type YouTubeSearchFetcher = (
  url: string,
) => Promise<{ ok: boolean; status: number; text: () => Promise<string> }>;

export function normalizeYouTubeSearchQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim().slice(0, YOUTUBE_SEARCH_MAX_QUERY_LENGTH);
}

export function buildYouTubeSearchPageUrl(query: string): string {
  const normalized = normalizeYouTubeSearchQuery(query);
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(normalized)}&hl=pt-BR&gl=BR`;
}

export function isYouTubeVideoId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{11}$/.test(value);
}

export function buildYouTubeWatchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textFromValue(value: unknown): string {
  if (typeof value === "string") return value.trim();
  const record = asRecord(value);
  if (!record) return "";
  if (typeof record['simpleText'] === "string") return record['simpleText'].trim();
  if (Array.isArray(record['runs'])) {
    return record['runs']
      .map((run) => {
        const runRecord = asRecord(run);
        return runRecord && typeof runRecord['text'] === "string" ? runRecord['text'] : "";
      })
      .join("")
      .trim();
  }
  return "";
}

function thumbnailFromValue(value: unknown, id: string): string {
  const fallback = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const record = asRecord(value);
  const thumbnails = record?.['thumbnails'];
  if (!Array.isArray(thumbnails)) return fallback;
  let bestUrl = "";
  let bestWidth = -1;
  for (const item of thumbnails) {
    const thumb = asRecord(item);
    if (!thumb || typeof thumb['url'] !== "string") continue;
    try {
      const parsed = new URL(thumb['url']);
      if (parsed.protocol !== "https:" || parsed.hostname !== "i.ytimg.com") continue;
    } catch {
      continue;
    }
    const width = typeof thumb['width'] === "number" ? thumb['width'] : 0;
    if (width >= bestWidth) {
      bestWidth = width;
      bestUrl = thumb['url'];
    }
  }
  return bestUrl || fallback;
}

function resultFromRenderer(value: unknown): YouTubeSearchResult | null {
  const renderer = asRecord(value);
  if (!renderer || !isYouTubeVideoId(renderer['videoId'])) return null;
  const id = renderer['videoId'];
  const title = textFromValue(renderer['title']);
  if (!title) return null;
  const channel =
    textFromValue(renderer['ownerText']) ||
    textFromValue(renderer['longBylineText']) ||
    textFromValue(renderer['shortBylineText']);
  const durationLabel = textFromValue(renderer['lengthText']);
  const viewCountLabel = textFromValue(renderer['viewCountText']);
  const publishedLabel = textFromValue(renderer['publishedTimeText']);
  return {
    id,
    title,
    channel,
    url: buildYouTubeWatchUrl(id),
    thumbnailUrl: thumbnailFromValue(renderer['thumbnail'], id),
    ...(durationLabel ? { durationLabel } : {}),
    ...(viewCountLabel ? { viewCountLabel } : {}),
    ...(publishedLabel ? { publishedLabel } : {}),
  };
}

export function parseYouTubeSearchResults(
  data: unknown,
  limit: number = YOUTUBE_SEARCH_RESULT_LIMIT,
): YouTubeSearchResult[] {
  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();
  const visit = (value: unknown, depth: number): void => {
    if (results.length >= limit || depth > 24 || !value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item, depth + 1);
      return;
    }
    const record = value as Record<string, unknown>;
    if ("videoRenderer" in record) {
      const result = resultFromRenderer(record['videoRenderer']);
      if (result && !seen.has(result.id)) {
        seen.add(result.id);
        results.push(result);
      }
    }
    for (const child of Object.values(record)) visit(child, depth + 1);
  };
  visit(data, 0);
  return results;
}

export function extractYtInitialData(html: string): unknown | null {
  const marker = "var ytInitialData =";
  const markerIndex = html.indexOf(marker);
  if (markerIndex < 0) return null;
  const start = html.indexOf("{", markerIndex + marker.length);
  if (start < 0) return null;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < html.length; index += 1) {
    const char = html[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(start, index + 1)) as unknown;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function parseYouTubeSearchHtml(
  html: string,
  limit: number = YOUTUBE_SEARCH_RESULT_LIMIT,
): YouTubeSearchResult[] | null {
  const data = extractYtInitialData(html);
  if (!data) return null;
  return parseYouTubeSearchResults(data, limit);
}

export function normalizeYouTubeSearchResults(
  payload: unknown,
  limit: number = YOUTUBE_SEARCH_RESULT_LIMIT,
): YouTubeSearchResult[] {
  const record = asRecord(payload);
  const items = Array.isArray(payload) ? payload : record?.['results'];
  if (!Array.isArray(items)) return [];
  const results: YouTubeSearchResult[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const entry = asRecord(item);
    if (!entry || !isYouTubeVideoId(entry['id']) || seen.has(entry['id'])) continue;
    const title = typeof entry['title'] === "string" ? entry['title'].trim() : "";
    if (!title) continue;
    seen.add(entry['id']);
    const optional = (key: string): string | undefined =>
      typeof entry[key] === "string" && entry[key].trim() ? entry[key].trim() : undefined;
    const durationLabel = optional("durationLabel");
    const viewCountLabel = optional("viewCountLabel");
    const publishedLabel = optional("publishedLabel");
    results.push({
      id: entry['id'],
      title,
      channel: typeof entry['channel'] === "string" ? entry['channel'].trim() : "",
      url: buildYouTubeWatchUrl(entry['id']),
      thumbnailUrl:
        typeof entry['thumbnailUrl'] === "string" &&
        entry['thumbnailUrl'].startsWith("https://i.ytimg.com/")
          ? entry['thumbnailUrl']
          : `https://i.ytimg.com/vi/${entry['id']}/hqdefault.jpg`,
      ...(durationLabel ? { durationLabel } : {}),
      ...(viewCountLabel ? { viewCountLabel } : {}),
      ...(publishedLabel ? { publishedLabel } : {}),
    });
    if (results.length >= limit) break;
  }
  return results;
}

export function mapYouTubeSearchHttpError(status: number): YouTubeSearchError {
  if (status === 429) {
    return new YouTubeSearchError(
      "O YouTube limitou as buscas por agora. Aguarde um pouco e tente de novo, ou abra a busca direto no YouTube.",
      429,
    );
  }
  return new YouTubeSearchError(
    "A busca no YouTube está indisponível agora. Tente de novo em instantes, ou abra a busca direto no YouTube.",
    502,
  );
}

export function getYouTubeSearchErrorMessage(payload: unknown, status: number): string {
  const record = asRecord(payload);
  if (record && typeof record['error'] === "string" && record['error'].trim()) {
    return record['error'].trim();
  }
  if (status === 400) return "Digite um tema para buscar no YouTube.";
  return mapYouTubeSearchHttpError(status).message;
}

export async function searchYouTubeIdeas(
  rawQuery: string,
  fetcher: YouTubeSearchFetcher,
): Promise<{ query: string; results: YouTubeSearchResult[] }> {
  const query = normalizeYouTubeSearchQuery(rawQuery);
  if (!query) {
    throw new YouTubeSearchError("Digite um tema para buscar no YouTube.", 400);
  }
  let response: { ok: boolean; status: number; text: () => Promise<string> };
  try {
    response = await fetcher(buildYouTubeSearchPageUrl(query));
  } catch {
    throw mapYouTubeSearchHttpError(0);
  }
  if (!response.ok) throw mapYouTubeSearchHttpError(response.status);
  const results = parseYouTubeSearchHtml(await response.text());
  if (!results) throw mapYouTubeSearchHttpError(502);
  return { query, results };
}
