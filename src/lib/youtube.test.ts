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
    });
  });
});
