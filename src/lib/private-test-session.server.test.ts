import { describe, expect, it, vi } from "vitest";

import {
  clearPrivateTestCookie,
  createPrivateTestCookie,
  getPrivateTestSecret,
  hasValidPrivateTestSession,
  privateTestCredentialsMatch,
} from "./private-test-session.server";

const secret = "test-only-secret-with-at-least-32-characters";

describe("private test sessions", () => {
  it("enables private test access only with a sufficiently long server secret", () => {
    expect(getPrivateTestSecret({ CORTA_PRIVATE_TEST_SECRET: secret })).toBe(secret);
    expect(getPrivateTestSecret({ CORTA_PRIVATE_TEST_SECRET: "too-short" })).toBeNull();
    expect(getPrivateTestSecret({})).toBeNull();
  });

  it("compares the supplied key without accepting partial or oversized values", () => {
    const env = { CORTA_PRIVATE_TEST_SECRET: secret };
    expect(privateTestCredentialsMatch(secret, env)).toBe(true);
    expect(privateTestCredentialsMatch(`${secret}x`, env)).toBe(false);
    expect(privateTestCredentialsMatch("wrong", env)).toBe(false);
    expect(privateTestCredentialsMatch("x".repeat(257), env)).toBe(false);
  });

  it("creates a signed HttpOnly cookie and validates it on the server", async () => {
    const cookie = await createPrivateTestCookie(secret, true);
    expect(cookie).toContain("corta_private_test=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Max-Age=28800");

    const value = cookie.split(";")[0];
    const request = new Request("https://studio.example", { headers: { cookie: value ?? "" } });
    await expect(hasValidPrivateTestSession(request, { CORTA_PRIVATE_TEST_SECRET: secret })).resolves.toBe(true);
    await expect(hasValidPrivateTestSession(request, { CORTA_PRIVATE_TEST_SECRET: `${secret}changed` })).resolves.toBe(false);
  });

  it("rejects a session after its eight-hour expiry", async () => {
    vi.useFakeTimers();
    try {
      const env = { CORTA_PRIVATE_TEST_SECRET: secret };
      const cookie = await createPrivateTestCookie(secret, false);
      const request = new Request("https://studio.example", {
        headers: { cookie: cookie.split(";")[0] ?? "" },
      });
      await expect(hasValidPrivateTestSession(request, env)).resolves.toBe(true);
      vi.advanceTimersByTime(8 * 60 * 60 * 1_000 + 1_000);
      await expect(hasValidPrivateTestSession(request, env)).resolves.toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects missing, malformed and tampered cookies", async () => {
    const env = { CORTA_PRIVATE_TEST_SECRET: secret };
    await expect(hasValidPrivateTestSession(new Request("https://studio.example"), env)).resolves.toBe(false);
    await expect(hasValidPrivateTestSession(new Request("https://studio.example", {
      headers: { cookie: "corta_private_test=not-a-valid-token" },
    }), env)).resolves.toBe(false);
    const cookie = await createPrivateTestCookie(secret, false);
    const pair = cookie.split(";")[0] ?? "";
    const token = decodeURIComponent(pair.slice(pair.indexOf("=") + 1));
    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.${"0".repeat(64)}`;
    await expect(hasValidPrivateTestSession(new Request("https://studio.example", {
      headers: { cookie: `corta_private_test=${encodeURIComponent(tampered)}` },
    }), env)).resolves.toBe(false);
  });

  it("clears the private cookie with HttpOnly and zero max age", () => {
    const cookie = clearPrivateTestCookie(true);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("Secure");
  });
});
