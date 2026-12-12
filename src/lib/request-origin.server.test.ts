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

  it("rejects a different, sibling-subdomain, malformed or non-canonical Origin", () => {
    for (const origin of [
      "https://attacker.example",
      "https://sub.studio.example",
      "null",
      "https://studio.example/",
      "not a url",
    ]) {
      const request = new Request("https://studio.example/api/transcribe", {
        method: "POST",
        headers: { origin },
      });
      expect(isSameOriginBrowserRequest(request)).toBe(false);
    }
  });

  it("does not let same-origin Fetch Metadata override a conflicting Origin", () => {
    const request = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { origin: "https://attacker.example", "sec-fetch-site": "same-origin" },
    });
    expect(isSameOriginBrowserRequest(request)).toBe(false);
  });

  it("rejects cross-site and same-site Fetch Metadata when Origin is absent", () => {
    for (const fetchSite of ["cross-site", "same-site"]) {
      const request = new Request("https://studio.example/api/transcribe", {
        method: "POST",
        headers: { "sec-fetch-site": fetchSite },
      });
      expect(isSameOriginBrowserRequest(request)).toBe(false);
    }
  });

  it("accepts same-origin and user-initiated browser requests without Origin", () => {
    for (const fetchSite of ["same-origin", "none"]) {
      const request = new Request("https://studio.example/api/transcribe", {
        method: "POST",
        headers: { "sec-fetch-site": fetchSite },
      });
      expect(isSameOriginBrowserRequest(request)).toBe(true);
    }
  });

  it("rejects unknown Fetch Metadata values when Origin is absent", () => {
    const request = new Request("https://studio.example/api/transcribe", {
      method: "POST",
      headers: { "sec-fetch-site": "unexpected" },
    });
    expect(isSameOriginBrowserRequest(request)).toBe(false);
  });

  it("rejects requests without Origin or Fetch Metadata", () => {
    const request = new Request("https://studio.example/api/transcribe", { method: "POST" });
    expect(isSameOriginBrowserRequest(request)).toBe(false);
  });
});
