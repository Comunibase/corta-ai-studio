import { BROLL_FILE_TYPES, BROLL_MAX_FILE_BYTES } from "./broll-edit";

/**
 * Banco de imagem e vídeo (Pexels) para B-roll, com a chave do próprio
 * usuário. A chave sai do navegador direto para a API da Pexels, em
 * cabeçalho, e nunca passa pelo nosso servidor nem aparece em erros.
 */
export type StockMediaKind = "photo" | "video";

export interface StockMediaItem {
  id: string;
  kind: StockMediaKind;
  title: string;
  author: string;
  pageUrl: string;
  thumbnailUrl: string;
  downloadUrl: string;
  fileName: string;
  mimeType: string;
  width: number;
  height: number;
  durationSeconds: number | null;
}

export class PexelsStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PexelsStockError";
  }
}

type FetchImpl = typeof fetch;

const PEXELS_API_BASE = "https://api.pexels.com/v1";
const TOO_LARGE_MESSAGE =
  "Este arquivo passa de 100 MB e é grande demais para B-roll. Escolha outro item do banco.";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function buildPexelsSearchUrls(
  query: string,
  perPage = 12,
): { photos: string; videos: string } {
  const params = new URLSearchParams({
    query: query.trim(),
    per_page: String(perPage),
    locale: "pt-BR",
  });
  return {
    photos: `${PEXELS_API_BASE}/search?${params.toString()}`,
    videos: `${PEXELS_API_BASE}/videos/search?${params.toString()}`,
  };
}

/** Melhor variante da foto: alta resolução sem baixar o original gigante. */
export function pickPexelsPhotoUrls(
  src: unknown,
): { downloadUrl: string; thumbnailUrl: string } | null {
  const variants = asRecord(src);
  const downloadUrl =
    asString(variants["large2x"]) ||
    asString(variants["large"]) ||
    asString(variants["original"]) ||
    asString(variants["medium"]);
  if (!downloadUrl) return null;
  const thumbnailUrl =
    asString(variants["medium"]) || asString(variants["small"]) || asString(variants["tiny"]) || downloadUrl;
  return { downloadUrl, thumbnailUrl };
}

export interface PexelsVideoFile {
  link: string;
  width: number;
  height: number;
  fileType: string;
}

/**
 * Melhor variante do vídeo: a menor que ainda entrega Full HD no lado
 * curto (qualidade de sobra para o corte vertical sem pesar o projeto);
 * se nenhuma alcança, fica a maior disponível. Só formatos que o B-roll
 * aceita entram na escolha.
 */
export function pickPexelsVideoFile(files: unknown): PexelsVideoFile | null {
  const candidates = asArray(files)
    .map((file) => {
      const record = asRecord(file);
      return {
        link: asString(record["link"]),
        width: asNumber(record["width"]),
        height: asNumber(record["height"]),
        fileType: asString(record["file_type"]),
      };
    })
    .filter((file) => file.link && (BROLL_FILE_TYPES as readonly string[]).includes(file.fileType));
  if (candidates.length === 0) return null;
  const shortSide = (file: PexelsVideoFile) => Math.min(file.width, file.height);
  const fullHd = candidates
    .filter((file) => shortSide(file) >= 1080)
    .sort((a, b) => a.width * a.height - b.width * b.height);
  if (fullHd.length > 0) return fullHd[0] ?? null;
  return [...candidates].sort((a, b) => b.width * b.height - a.width * a.height)[0] ?? null;
}

export function parsePexelsPhotos(payload: unknown): StockMediaItem[] {
  return asArray(asRecord(payload)["photos"]).flatMap((photo) => {
    const record = asRecord(photo);
    const urls = pickPexelsPhotoUrls(record["src"]);
    const id = asNumber(record["id"]);
    if (!urls || !id) return [];
    const author = asString(record["photographer"]) || "Pexels";
    return [
      {
        id: `photo-${id}`,
        kind: "photo" as const,
        title: asString(record["alt"]) || `Foto de ${author}`,
        author,
        pageUrl: asString(record["url"]) || "https://www.pexels.com",
        thumbnailUrl: urls.thumbnailUrl,
        downloadUrl: urls.downloadUrl,
        fileName: `pexels-foto-${id}.jpg`,
        mimeType: "image/jpeg",
        width: asNumber(record["width"]),
        height: asNumber(record["height"]),
        durationSeconds: null,
      },
    ];
  });
}

export function parsePexelsVideos(payload: unknown): StockMediaItem[] {
  return asArray(asRecord(payload)["videos"]).flatMap((video) => {
    const record = asRecord(video);
    const file = pickPexelsVideoFile(record["video_files"]);
    const id = asNumber(record["id"]);
    if (!file || !id) return [];
    const author = asString(asRecord(record["user"])["name"]) || "Pexels";
    const extension =
      file.fileType === "video/webm" ? "webm" : file.fileType === "video/quicktime" ? "mov" : "mp4";
    return [
      {
        id: `video-${id}`,
        kind: "video" as const,
        title: `Vídeo de ${author}`,
        author,
        pageUrl: asString(record["url"]) || "https://www.pexels.com",
        thumbnailUrl: asString(record["image"]) || file.link,
        downloadUrl: file.link,
        fileName: `pexels-video-${id}.${extension}`,
        mimeType: file.fileType,
        width: file.width || asNumber(record["width"]),
        height: file.height || asNumber(record["height"]),
        durationSeconds: asNumber(record["duration"]) || null,
      },
    ];
  });
}

export function pexelsErrorMessage(status: number | null): string {
  if (status === 401 || status === 403) {
    return "Chave da Pexels inválida ou sem permissão. Confira a chave nas Configurações e tente de novo.";
  }
  if (status === 429) {
    return "Limite de buscas da Pexels atingido. Aguarde um pouco e tente de novo.";
  }
  if (status === 400) {
    return 'Busca inválida para a Pexels. Tente outro termo, como "praia" ou "escritório".';
  }
  if (status === 404) {
    return "Este item não está mais disponível na Pexels. Escolha outro resultado.";
  }
  if (status !== null && status >= 500) {
    return "A Pexels está indisponível agora. Tente de novo em alguns minutos.";
  }
  if (status === null) {
    return "Não foi possível falar com a Pexels. Confira sua conexão e tente de novo.";
  }
  return "A busca na Pexels falhou. Tente de novo.";
}

async function fetchPexelsJson(url: string, apiKey: string, fetchImpl: FetchImpl): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, { headers: { Authorization: apiKey } });
  } catch {
    throw new PexelsStockError(pexelsErrorMessage(null));
  }
  if (!response.ok) throw new PexelsStockError(pexelsErrorMessage(response.status));
  try {
    return await response.json();
  } catch {
    throw new PexelsStockError("A Pexels devolveu uma resposta inesperada. Tente de novo.");
  }
}

function interleave(photos: StockMediaItem[], videos: StockMediaItem[]): StockMediaItem[] {
  const mixed: StockMediaItem[] = [];
  const total = Math.max(photos.length, videos.length);
  for (let index = 0; index < total; index += 1) {
    const video = videos[index];
    if (video) mixed.push(video);
    const photo = photos[index];
    if (photo) mixed.push(photo);
  }
  return mixed;
}

/** Busca fotos e vídeos ao mesmo tempo; se um lado falhar, o outro aparece. */
export async function searchPexelsStock(
  query: string,
  apiKey: string,
  fetchImpl: FetchImpl = fetch,
): Promise<StockMediaItem[]> {
  if (!query.trim()) return [];
  if (!apiKey.trim()) {
    throw new PexelsStockError("Cadastre sua chave da Pexels nas Configurações para buscar no banco.");
  }
  const urls = buildPexelsSearchUrls(query);
  const [photos, videos] = await Promise.allSettled([
    fetchPexelsJson(urls.photos, apiKey.trim(), fetchImpl).then(parsePexelsPhotos),
    fetchPexelsJson(urls.videos, apiKey.trim(), fetchImpl).then(parsePexelsVideos),
  ]);
  if (photos.status === "rejected" && videos.status === "rejected") {
    throw photos.reason instanceof Error
      ? photos.reason
      : new PexelsStockError(pexelsErrorMessage(null));
  }
  return interleave(
    photos.status === "fulfilled" ? photos.value : [],
    videos.status === "fulfilled" ? videos.value : [],
  );
}

/**
 * Baixa o arquivo escolhido para Blob no navegador, para o projeto salvo
 * continuar abrindo sem depender do link externo. Sem a chave: o arquivo
 * vem do CDN público da Pexels.
 */
export async function downloadStockMedia(
  item: StockMediaItem,
  fetchImpl: FetchImpl = fetch,
): Promise<File> {
  let response: Response;
  try {
    response = await fetchImpl(item.downloadUrl);
  } catch {
    throw new PexelsStockError(
      "Não foi possível baixar o arquivo da Pexels. Confira sua conexão e tente de novo.",
    );
  }
  if (!response.ok) throw new PexelsStockError(pexelsErrorMessage(response.status));
  const declaredSize = Number(response.headers.get("content-length"));
  if (Number.isFinite(declaredSize) && declaredSize > BROLL_MAX_FILE_BYTES) {
    throw new PexelsStockError(TOO_LARGE_MESSAGE);
  }
  const blob = await response.blob();
  if (blob.size > BROLL_MAX_FILE_BYTES) throw new PexelsStockError(TOO_LARGE_MESSAGE);
  const type = (BROLL_FILE_TYPES as readonly string[]).includes(blob.type) ? blob.type : item.mimeType;
  return new File([blob], item.fileName, { type });
}
