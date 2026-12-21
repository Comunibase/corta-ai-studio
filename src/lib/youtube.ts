export type YouTubeVideo = {
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
  startSeconds: number;
};

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

function parseTimestamp(value: string | null): number {
  if (!value) return 0;
  if (/^\d+$/.test(value)) return Math.min(86_400, Number(value));
  const match = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
  if (!match || !match[0]) return 0;
  const seconds = Number(match[1] ?? 0) * 3600 + Number(match[2] ?? 0) * 60 + Number(match[3] ?? 0);
  return Number.isFinite(seconds) ? Math.min(86_400, seconds) : 0;
}

/**
 * Accept only standard YouTube watch, youtu.be, Shorts and embed URLs.
 * This validates a public video URL; it does not bypass privacy, age,
 * region, or other playback restrictions.
 */
export function parseYouTubeUrl(value: string): YouTubeVideo | null {
  const raw = value.trim();
  if (!raw || raw.length > 2048) return null;

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  // Credentials and custom ports are unnecessary for public YouTube links.
  if (url.username || url.password || (url.port && url.port !== "80" && url.port !== "443")) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  let videoId: string | null = null;

  if (host === "youtu.be") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length === 1) videoId = parts[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/watch") videoId = url.searchParams.get("v");
    else if (["shorts", "embed", "live"].includes(parts[0] ?? "") && parts.length === 2) videoId = parts[1] ?? null;
  } else {
    return null;
  }

  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) return null;

  const startSeconds = parseTimestamp(url.searchParams.get("t") ?? url.searchParams.get("start"));
  const canonical = new URL("https://www.youtube.com/watch");
  canonical.searchParams.set("v", videoId);
  if (startSeconds > 0) canonical.searchParams.set("t", String(startSeconds));
  const embed = new URL(`https://www.youtube-nocookie.com/embed/${videoId}`);
  if (startSeconds > 0) embed.searchParams.set("start", String(startSeconds));

  return {
    videoId,
    canonicalUrl: canonical.toString(),
    embedUrl: embed.toString(),
    startSeconds,
  };
}


/** Build an official embed URL focused on a single suggested clip. */
export function buildYouTubeClipEmbedUrl(value: string, start: number, end: number): string {
  const parsed = parseYouTubeUrl(value);
  if (!parsed) throw new TypeError("Informe um link válido do YouTube.");
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end > 30 * 60 + 1) {
    throw new RangeError("Intervalo de corte inválido para a prévia do YouTube.");
  }
  const url = new URL(parsed.embedUrl);
  url.searchParams.set("start", String(Math.floor(start)));
  url.searchParams.set("end", String(Math.ceil(end)));
  return url.toString();
}
