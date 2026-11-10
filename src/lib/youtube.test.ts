import { describe, expect, it } from "vitest";

import { parseYouTubeUrl } from "./youtube";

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
