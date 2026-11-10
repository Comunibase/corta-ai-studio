export type YouTubeVideo = {
  videoId: string;
  canonicalUrl: string;
  embedUrl: string;
};

const VIDEO_ID_PATTERN = /^[a-zA-Z0-9_-]{11}$/;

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
    videoId = url.pathname.split("/").filter(Boolean)[0] ?? null;
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    if (url.pathname === "/watch") videoId = url.searchParams.get("v");
    else if (["shorts", "embed", "live"].includes(parts[0] ?? "")) videoId = parts[1] ?? null;
  } else {
    return null;
  }

  if (!videoId || !VIDEO_ID_PATTERN.test(videoId)) return null;

  return {
    videoId,
    canonicalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
  };
}
