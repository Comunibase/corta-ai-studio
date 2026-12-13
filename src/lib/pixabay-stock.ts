/**
 * Passo 44 — Banco de B-roll da Pixabay.
 *
 * Busca fotos e vídeos gratuitos com a chave Pixabay do próprio usuário,
 * direto do aparelho (sem servidor do Corta no meio). A chave fica nas
 * Configurações (api-keys.ts) e vai como parâmetro `key` da API pública:
 * - fotos:  GET https://pixabay.com/api/?key=CHAVE&q=TERMO&image_type=photo
 * - vídeos: GET https://pixabay.com/api/videos/?key=CHAVE&q=TERMO
 *
 * Escolher um resultado BAIXA o arquivo (foto em largeImageURL, até
 * 1280px; vídeo preferindo large/medium até 1080p) e entrega um File
 * local, que entra pelo mesmo caminho de um B-roll enviado do aparelho —
 * sem hotlink permanente no projeto. A Pixabay limita a API a 100
 * requisições por minuto por chave.
 */

export type StockMediaKind = "photo" | "video";

export interface StockMediaItem {
  id: string;
  kind: StockMediaKind;
  title: string;
  thumbUrl: string;
  downloadUrl: string;
  pageUrl: string;
  author: string;
  width: number;
  height: number;
  durationSeconds: number | null;
}

export interface PixabayPhotoHit {
  id: number;
  pageURL?: string;
  tags?: string;
  previewURL?: string;
  webformatURL?: string;
  webformatWidth?: number;
  webformatHeight?: number;
  largeImageURL?: string;
  imageWidth?: number;
  imageHeight?: number;
  user?: string;
}

export interface PixabayVideoFile {
  url?: string;
  width?: number;
  height?: number;
  size?: number;
}

export interface PixabayVideoHit {
  id: number;
  pageURL?: string;
  tags?: string;
  duration?: number;
  picture_id?: string;
  user?: string;
  videos?: {
    large?: PixabayVideoFile;
    medium?: PixabayVideoFile;
    small?: PixabayVideoFile;
    tiny?: PixabayVideoFile;
  };
}

interface PixabaySearchResponse<T> {
  total?: number;
  totalHits?: number;
  hits?: T[];
}

/** Teto do download de um item do banco (protege a memória do aparelho). */
export const MAX_STOCK_DOWNLOAD_BYTES = 64 * 1024 * 1024;

const PIXABAY_PHOTO_API_URL = "https://pixabay.com/api/";
const PIXABAY_VIDEO_API_URL = "https://pixabay.com/api/videos/";
const DEFAULT_PER_PAGE = 18;

function clampPerPage(perPage: number | undefined): number {
  const value =
    typeof perPage === "number" && Number.isFinite(perPage)
      ? perPage
      : DEFAULT_PER_PAGE;
  return Math.min(200, Math.max(3, Math.floor(value)));
}

/**
 * Arquivo de vídeo para baixar: prefere large, depois medium, small e
 * tiny, ficando com o primeiro de até 1080p de altura. Se todos passarem
 * de 1080p, usa o menor disponível para não pesar no aparelho.
 */
export function pickPixabayVideoFile(
  hit: PixabayVideoHit,
): PixabayVideoFile | null {
  const files = [
    hit.videos?.large,
    hit.videos?.medium,
    hit.videos?.small,
    hit.videos?.tiny,
  ].filter((file): file is PixabayVideoFile => Boolean(file?.url));
  return (
    files.find((file) => (file.height ?? 0) <= 1080) ??
    files[files.length - 1] ??
    null
  );
}

export function mapPixabayPhotoHit(
  hit: PixabayPhotoHit,
): StockMediaItem | null {
  const downloadUrl = hit.largeImageURL || hit.webformatURL || "";
  const thumbUrl = hit.webformatURL || hit.previewURL || downloadUrl;
  if (!downloadUrl || !thumbUrl) return null;
  return {
    id: `pixabay-photo-${hit.id}`,
    kind: "photo",
    title: hit.tags?.trim() || "Foto da Pixabay",
    thumbUrl,
    downloadUrl,
    pageUrl: hit.pageURL ?? "https://pixabay.com/",
    author: hit.user?.trim() || "Pixabay",
    width: hit.imageWidth ?? hit.webformatWidth ?? 0,
    height: hit.imageHeight ?? hit.webformatHeight ?? 0,
    durationSeconds: null,
  };
}

export function mapPixabayVideoHit(
  hit: PixabayVideoHit,
): StockMediaItem | null {
  const file = pickPixabayVideoFile(hit);
  const thumbUrl = hit.picture_id
    ? `https://i.vimeocdn.com/video/${hit.picture_id}_295x166.jpg`
    : "";
  if (!file?.url || !thumbUrl) return null;
  return {
    id: `pixabay-video-${hit.id}`,
    kind: "video",
    title: hit.tags?.trim() || "Vídeo da Pixabay",
    thumbUrl,
    downloadUrl: file.url,
    pageUrl: hit.pageURL ?? "https://pixabay.com/",
    author: hit.user?.trim() || "Pixabay",
    width: file.width ?? 0,
    height: file.height ?? 0,
    durationSeconds: hit.duration ?? null,
  };
}

async function pixabayFetch<T>(
  url: string,
  fetchImpl: typeof fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url);
  } catch {
    throw new Error(
      "Não foi possível falar com a Pixabay. Confira sua conexão e tente de novo.",
    );
  }
  if (response.ok) {
    return (await response.json()) as T;
  }
  if (response.status === 429) {
    throw new Error(
      "Limite da Pixabay atingido (100 buscas por minuto). Aguarde um minuto e tente de novo.",
    );
  }
  if (
    response.status === 400 ||
    response.status === 401 ||
    response.status === 403
  ) {
    throw new Error(
      "Chave da Pixabay inválida. Confira a chave cadastrada nas Configurações.",
    );
  }
  throw new Error(
    `A Pixabay respondeu com erro (${response.status}). Tente de novo em instantes.`,
  );
}

interface PixabaySearchArgs {
  apiKey: string;
  query: string;
  perPage?: number;
  fetchImpl?: typeof fetch;
}

function validateSearchArgs(apiKey: string, query: string): string {
  if (!apiKey.trim()) {
    throw new Error(
      "Cadastre sua chave da Pixabay nas Configurações para buscar no banco de imagem.",
    );
  }
  const term = query.trim();
  if (!term) {
    throw new Error("Digite o que você procura no banco de imagem.");
  }
  return term;
}

export async function searchPixabayPhotos({
  apiKey,
  query,
  perPage,
  fetchImpl = fetch,
}: PixabaySearchArgs): Promise<StockMediaItem[]> {
  const term = validateSearchArgs(apiKey, query);
  const params = new URLSearchParams({
    key: apiKey.trim(),
    q: term,
    image_type: "photo",
    orientation: "horizontal",
    safesearch: "true",
    lang: "pt",
    per_page: String(clampPerPage(perPage)),
  });
  const data = await pixabayFetch<PixabaySearchResponse<PixabayPhotoHit>>(
    `${PIXABAY_PHOTO_API_URL}?${params.toString()}`,
    fetchImpl,
  );
  return (data.hits ?? [])
    .map(mapPixabayPhotoHit)
    .filter((item): item is StockMediaItem => item !== null);
}

export async function searchPixabayVideos({
  apiKey,
  query,
  perPage,
  fetchImpl = fetch,
}: PixabaySearchArgs): Promise<StockMediaItem[]> {
  const term = validateSearchArgs(apiKey, query);
  const params = new URLSearchParams({
    key: apiKey.trim(),
    q: term,
    safesearch: "true",
    lang: "pt",
    per_page: String(clampPerPage(perPage)),
  });
  const data = await pixabayFetch<PixabaySearchResponse<PixabayVideoHit>>(
    `${PIXABAY_VIDEO_API_URL}?${params.toString()}`,
    fetchImpl,
  );
  return (data.hits ?? [])
    .map(mapPixabayVideoHit)
    .filter((item): item is StockMediaItem => item !== null);
}

/** Busca fotos e vídeos em paralelo; vídeos primeiro (B-roll em movimento). */
export async function searchPixabayStock(
  args: PixabaySearchArgs,
): Promise<StockMediaItem[]> {
  const [photos, videos] = await Promise.all([
    searchPixabayPhotos(args),
    searchPixabayVideos(args),
  ]);
  return [...videos, ...photos];
}

function extensionFromUrl(url: string, fallback: string): string {
  try {
    const pathname = new URL(url).pathname;
    const match = pathname.match(/\.([a-z0-9]{2,5})$/i);
    const extension = match?.[1]; return extension ? extension.toLowerCase() : fallback;
  } catch {
    return fallback;
  }
}

export function stockFileName(item: StockMediaItem): string {
  const fallback = item.kind === "video" ? "mp4" : "jpg";
  return `${item.id}.${extensionFromUrl(item.downloadUrl, fallback)}`;
}

/**
 * Baixa o arquivo escolhido e entrega um File local (mesmo caminho de um
 * B-roll enviado do aparelho). Recusa arquivos acima do teto para não
 * travar o editor no celular.
 */
export async function downloadStockMedia(
  item: StockMediaItem,
  fetchImpl: typeof fetch = fetch,
): Promise<File> {
  let response: Response;
  try {
    response = await fetchImpl(item.downloadUrl);
  } catch {
    throw new Error(
      "Não foi possível baixar esse item do banco. Confira sua conexão e tente de novo.",
    );
  }
  if (!response.ok) {
    throw new Error(
      `Não foi possível baixar esse item do banco (erro ${response.status}).`,
    );
  }
  const blob = await response.blob();
  if (blob.size > MAX_STOCK_DOWNLOAD_BYTES) {
    throw new Error(
      "Esse arquivo do banco é grande demais para o editor (acima de 64 MB). Escolha outro item.",
    );
  }
  const type =
    blob.type || (item.kind === "video" ? "video/mp4" : "image/jpeg");
  return new File([blob], stockFileName(item), { type });
}
