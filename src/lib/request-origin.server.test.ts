import { describe, expect, it } from "vitest";

import { isSameOriginBrowserRequest } from "./request-origin.server";

describe("same-origin browser request guard", () => {
  it("accepts an exact same-origin POST", () => {
    const request = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { origin: "https://studio.example", "sec-fetch-site": "same-origin" },
    });
    expect(isSameOriginBrowserRequest(request)).toBe(true);
  });

  it("rejects a different or malformed Origin", () => {
    const crossOrigin = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { origin: "https://attacker.example" },
    });
    const malformed = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { origin: "null" },
    });
    expect(isSameOriginBrowserRequest(crossOrigin)).toBe(false);
    expect(isSameOriginBrowserRequest(malformed)).toBe(false);
  });

  it("rejects cross-site Fetch Metadata even when Origin is absent", () => {
    const request = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    });
    expect(isSameOriginBrowserRequest(request)).toBe(false);
  });

  it("does not mistake missing browser metadata for authentication", () => {
    const request = new Request("https://studio.example/api/transcribe", { method: "POST" });
    expect(isSameOriginBrowserRequest(request)).toBe(true);
  });
});
