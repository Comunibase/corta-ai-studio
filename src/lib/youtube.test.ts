import { describe, expect, it } from "vitest";

import { buildYouTubeClipEmbedUrl, parseYouTubeUrl } from "./youtube";

describe("parseYouTubeUrl", () => {
  it.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?t=42",
    "https://youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube.com/live/dQw4w9WgXcQ",
  ])("accepts supported URL: %s", (url) => {
    expect(parseYouTubeUrl(url)?.videoId).toBe("dQw4w9WgXcQ");
  });

  it.each([
    "",
    "not a URL",
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)",
    "https://vimeo.com/123456",
    "https://www.youtube.com/watch?v=short",
    "https://www.youtube.com/watch",
    "https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com:8443/watch?v=dQw4w9WgXcQ",
    `https://www.youtube.com/watch?v=${"dQw4w9WgXcQ"}${"x".repeat(2050)}`,
  ])("rejects invalid or unsupported URL: %s", (url) => {
    expect(parseYouTubeUrl(url)).toBeNull();
  });

  it("returns a canonical URL and privacy-enhanced embed URL", () => {
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ")).toEqual({
      videoId: "dQw4w9WgXcQ",
      canonicalUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      startSeconds: 0,
    });
  });
});


describe("YouTube timestamps", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ?t=90", 90],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s", 90],
    ["https://www.youtube.com/shorts/dQw4w9WgXcQ?start=2", 2],
    ["https://youtu.be/dQw4w9WgXcQ?t=1h2m3s", 3723],
  ])("preserves a shared start time for %s", (url, seconds) => {
    const parsed = parseYouTubeUrl(url);
    expect(parsed?.startSeconds).toBe(seconds);
    expect(parsed?.embedUrl).toContain(`start=${seconds}`);
    expect(parsed?.canonicalUrl).toContain(`t=${seconds}`);
  });

  it("ignores malformed timestamps and caps unreasonable values", () => {
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=abc")?.startSeconds).toBe(0);
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ?t=999999")?.startSeconds).toBe(86400);
  });

  it("rejects short links with extra path segments", () => {
    expect(parseYouTubeUrl("https://youtu.be/dQw4w9WgXcQ/extra")).toBeNull();
  });
});


describe("YouTube clip preview URL", () => {
  it("builds an official embed URL with the selected clip range", () => {
    const url = new URL(buildYouTubeClipEmbedUrl(
      "https://youtu.be/abcdefghijk?t=90",
      12.4,
      38.2,
    ));
    expect(url.origin).toBe("https://www.youtube-nocookie.com");
    expect(url.pathname).toBe("/embed/abcdefghijk");
    expect(url.searchParams.get("start")).toBe("12");
    expect(url.searchParams.get("end")).toBe("39");
  });

  it("rejects invalid links and clip ranges", () => {
    expect(() => buildYouTubeClipEmbedUrl("https://example.com", 0, 10)).toThrow(/link válido/);
    expect(() => buildYouTubeClipEmbedUrl("https://youtu.be/abcdefghijk", -1, 10)).toThrow(/Intervalo/);
    expect(() => buildYouTubeClipEmbedUrl("https://youtu.be/abcdefghijk", 10, 10)).toThrow(/Intervalo/);
    expect(() => buildYouTubeClipEmbedUrl("https://youtu.be/abcdefghijk", 0, 2000)).toThrow(/Intervalo/);
  });
});
