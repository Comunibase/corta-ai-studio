import { describe, expect, it } from "vitest";

import { getRetryDelayMs, MAX_RETRY_AFTER_MS } from "./retry";

describe("getRetryDelayMs", () => {
  it("uses bounded exponential backoff when Retry-After is absent", () => {
    expect(getRetryDelayMs(0, null)).toBe(500);
    expect(getRetryDelayMs(1, null)).toBe(1_000);
    expect(getRetryDelayMs(2, null)).toBe(2_000);
    expect(getRetryDelayMs(8, null)).toBe(2_000);
  });

  it("accepts Retry-After in seconds and clamps it", () => {
    expect(getRetryDelayMs(0, "1.25")).toBe(1_250);
    expect(getRetryDelayMs(0, "90")).toBe(MAX_RETRY_AFTER_MS);
    expect(getRetryDelayMs(0, "0")).toBe(0);
  });

  it("accepts an HTTP date and uses the supplied clock", () => {
    const now = Date.parse("Tue, 10 Nov 2026 03:00:00 GMT");
    expect(getRetryDelayMs(0, "Tue, 10 Nov 2026 03:00:02 GMT", now)).toBe(2_000);
    expect(getRetryDelayMs(0, "Tue, 10 Nov 2026 02:59:59 GMT", now)).toBe(0);
  });

  it("falls back safely for invalid Retry-After values", () => {
    expect(getRetryDelayMs(1, "not-a-date")).toBe(1_000);
    expect(getRetryDelayMs(0, "")).toBe(500);
  });
});
