import { describe, expect, it, vi } from "vitest";

import {
  authenticateSupabaseRequest,
  createSupabaseAnonymousSession,
  clearSupabaseSessionCookies,
  createSupabaseSessionCookies,
  getSupabaseAuthConfig,
  readSupabaseSession,
  refreshSupabaseSession,
  revokeSupabaseSession,
  verifySupabaseAccessToken,
} from "./supabase-auth.server";

const env = {
  SUPABASE_URL: "https://project.supabase.co/",
  SUPABASE_ANON_KEY: "public-anon-key",
};

describe("server-side Supabase session helpers", () => {
  it("requires a valid HTTPS project URL and public anon key", () => {
    expect(getSupabaseAuthConfig(env)).toEqual({
      url: "https://project.supabase.co",
      anonKey: "public-anon-key",
    });
    expect(getSupabaseAuthConfig({ ...env, SUPABASE_URL: "http://example.com" })).toBeNull();
    for (const unsafeUrl of [
      "https://project.supabase.co/auth/v1",
      "https://project.supabase.co?redirect=https://attacker.example",
      "https://project.supabase.co#fragment",
      "https://user:pass@project.supabase.co",
      "https://project.supabase.co.evil.example",
      "https://supabase.co",
      "https://project.supa-base.co",
    ]) {
      expect(getSupabaseAuthConfig({ ...env, SUPABASE_URL: unsafeUrl })).toBeNull();
    }
    expect(getSupabaseAuthConfig({ ...env, SUPABASE_URL: "http://localhost:54321" })?.url).toBe("http://localhost:54321");
    expect(getSupabaseAuthConfig({ SUPABASE_URL: env.SUPABASE_URL })).toBeNull();
  });

  it("stores tokens only in HttpOnly, SameSite=Lax cookies", () => {
    const cookies = createSupabaseSessionCookies({
      access_token: "access token",
      refresh_token: "refresh/token",
      expires_in: 3600,
    }, true);
    expect(cookies).toHaveLength(2);
    expect(cookies[0]).toContain("corta_access_token=access%20token");
    expect(cookies[0]).toContain("HttpOnly");
    expect(cookies[0]).toContain("SameSite=Lax");
    expect(cookies[0]).toContain("Secure");
    expect(cookies[1]).toContain("corta_refresh_token=refresh%2Ftoken");
    const invalidExpiry = createSupabaseSessionCookies({
      access_token: "access",
      refresh_token: "refresh",
      expires_in: Number.NaN,
    }, true);
    expect(invalidExpiry[0]).toContain("Max-Age=3600");
  });

  it("reads session cookies and safely ignores malformed values", () => {
    const request = new Request("https://studio.example", {
      headers: { cookie: "corta_access_token=abc; corta_refresh_token=refresh%2Ftoken" },
    });
    expect(readSupabaseSession(request)).toEqual({
      accessToken: "abc",
      refreshToken: "refresh/token",
    });
    const malformed = new Request("https://studio.example", {
      headers: { cookie: "corta_access_token=%E0%A4%A" },
    });
    expect(readSupabaseSession(malformed).accessToken).toBeNull();
  });

  it("clears both session cookies", () => {
    const cookies = clearSupabaseSessionCookies(false);
    expect(cookies).toHaveLength(2);
    expect(cookies.every((value) => value.includes("Max-Age=0") && value.includes("HttpOnly"))).toBe(true);
  });

  it("validates the access token with Supabase instead of trusting client claims", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({ id: "user-123", email: "user@example.com" }),
    );
    await expect(verifySupabaseAccessToken("valid-token", fetcher, env)).resolves.toEqual({
      id: "user-123",
      email: "user@example.com",
      isAnonymous: false,
    });
    expect(fetcher).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/user", {
      method: "GET",
      headers: { apikey: "public-anon-key", authorization: "Bearer valid-token" },
      signal: expect.any(AbortSignal),
    });
  });

  it("identifies Supabase anonymous users from the verified Auth response", async () => {\n    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "guest-1", is_anonymous: true }));\n    await expect(verifySupabaseAccessToken("guest-token", fetcher, env)).resolves.toEqual({ id: "guest-1", isAnonymous: true });\n  });\n\n  it("creates only a verified anonymous Supabase session and forwards an optional CAPTCHA token", async () => {\n    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({\n      access_token: "guest-access", refresh_token: "guest-refresh", expires_in: 3600,\n      user: { id: "guest-1", is_anonymous: true },\n    }));\n    await expect(createSupabaseAnonymousSession("captcha-token", fetcher, env)).resolves.toEqual({\n      access_token: "guest-access", refresh_token: "guest-refresh", expires_in: 3600,\n    });\n    expect(fetcher).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/signup", expect.objectContaining({\n      method: "POST",\n      headers: { apikey: "public-anon-key", "content-type": "application/json" },\n      body: JSON.stringify({ data: {}, gotrue_meta_security: { captcha_token: "captcha-token" } }),\n    }));\n    const nonAnonymous = vi.fn<typeof fetch>().mockResolvedValue(Response.json({\n      access_token: "access", refresh_token: "refresh", user: { id: "user-1", is_anonymous: false },\n    }));\n    await expect(createSupabaseAnonymousSession(undefined, nonAnonymous, env)).resolves.toBeNull();\n  });\n\n  it("rejects invalid tokens and malformed user payloads", async () => {
    const unauthorized = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    await expect(verifySupabaseAccessToken("expired", unauthorized, env)).resolves.toBeNull();
    const malformed = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ email: "no-id@example.com" }));
    await expect(verifySupabaseAccessToken("token", malformed, env)).resolves.toBeNull();
    await expect(verifySupabaseAccessToken("token", fetch, {})).resolves.toBeNull();
    const oversizedTokenFetch = vi.fn<typeof fetch>();
    await expect(verifySupabaseAccessToken("a".repeat(8_193), oversizedTokenFetch, env)).resolves.toBeNull();
    expect(oversizedTokenFetch).not.toHaveBeenCalled();
  });

  it("refreshes a session server-side and rejects malformed provider responses", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      access_token: "new-access",
      refresh_token: "new-refresh",
      expires_in: 3600,
    }));
    await expect(refreshSupabaseSession("old-refresh", fetcher, env)).resolves.toEqual({
      access_token: "new-access",
      refresh_token: "new-refresh",
      expires_in: 3600,
    });
    expect(fetcher).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/token?grant_type=refresh_token", expect.objectContaining({
      method: "POST",
      headers: { apikey: "public-anon-key", "content-type": "application/json" },
      signal: expect.any(AbortSignal),
    }));
    const malformed = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: "only-one-token" }));
    await expect(refreshSupabaseSession("old-refresh", malformed, env)).resolves.toBeNull();
    const emptyTokens = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ access_token: "", refresh_token: "refresh" }));
    await expect(refreshSupabaseSession("old-refresh", emptyTokens, env)).resolves.toBeNull();
    const oversizedTokens = vi.fn<typeof fetch>().mockResolvedValue(Response.json({
      access_token: "a".repeat(8_193), refresh_token: "refresh",
    }));
    await expect(refreshSupabaseSession("old-refresh", oversizedTokens, env)).resolves.toBeNull();
  });

  it("revokes only the current Supabase session with a bounded request", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    await expect(revokeSupabaseSession("valid-token", fetcher, env)).resolves.toBe(true);
    expect(fetcher).toHaveBeenCalledWith("https://project.supabase.co/auth/v1/logout?scope=local", expect.objectContaining({
      method: "POST",
      headers: { apikey: "public-anon-key", authorization: "Bearer valid-token" },
      signal: expect.any(AbortSignal),
    }));
  });

  it("keeps local logout possible when remote revocation fails or is not configured", async () => {
    const failed = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 401 }));
    await expect(revokeSupabaseSession("revoked-token", failed, env)).resolves.toBe(false);
    const unavailable = vi.fn<typeof fetch>();
    await expect(revokeSupabaseSession("token", unavailable, {})).resolves.toBe(false);
    expect(unavailable).not.toHaveBeenCalled();
    await expect(revokeSupabaseSession("   ", unavailable, env)).resolves.toBe(false);
    await expect(revokeSupabaseSession("a".repeat(8_193), unavailable, env)).resolves.toBe(false);
    expect(unavailable).not.toHaveBeenCalled();
  });

  it("does not let a provider network error prevent the caller from completing logout", async () => {
    const offline = vi.fn<typeof fetch>().mockRejectedValue(new Error("network unavailable"));
    await expect(revokeSupabaseSession("valid-token", offline, env)).resolves.toBe(false);
  });

  it("authenticates requests using a verified access token", async () => {
    const request = new Request("https://studio.example/api/private", {
      headers: { cookie: "corta_access_token=valid-token" },
    });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ id: "user-123" }));
    const auth = await authenticateSupabaseRequest(request, fetcher, env);
    expect(auth.user).toEqual({ id: "user-123", isAnonymous: false });
    expect(auth.setCookies).toEqual([]);
  });

  it("refreshes expired sessions and returns replacement HttpOnly cookies", async () => {
    const request = new Request("https://studio.example/api/private", {
      headers: { cookie: "corta_access_token=expired; corta_refresh_token=refresh-token" },
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 }))
      .mockResolvedValueOnce(Response.json({ id: "user-456" }));
    const auth = await authenticateSupabaseRequest(request, fetcher, env);
    expect(auth.user).toEqual({ id: "user-456", isAnonymous: false });
    expect(auth.setCookies).toHaveLength(2);
    expect(auth.setCookies.every((value) => value.includes("HttpOnly") && value.includes("Secure"))).toBe(true);
  });

  it("rejects missing or invalid sessions", async () => {
    const request = new Request("https://studio.example/api/private");
    const auth = await authenticateSupabaseRequest(request, vi.fn<typeof fetch>(), env);
    expect(auth.user).toBeNull();
    expect(auth.setCookies).toEqual([]);
  });

  it("clears stale session cookies when access verification and refresh both fail", async () => {
    const request = new Request("https://studio.example/api/private", {
      headers: { cookie: "corta_access_token=revoked; corta_refresh_token=expired-refresh" },
    });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 400 }));
    const auth = await authenticateSupabaseRequest(request, fetcher, env);
    expect(auth.user).toBeNull();
    expect(auth.setCookies).toHaveLength(2);
    expect(auth.setCookies.every((value) => value.includes("Max-Age=0") && value.includes("HttpOnly") && value.includes("Secure"))).toBe(true);
  });

  it("does not emit cookie-clearing headers when no session cookies were sent", async () => {
    const request = new Request("https://studio.example/api/private");
    const auth = await authenticateSupabaseRequest(request, vi.fn<typeof fetch>(), env);
    expect(auth.user).toBeNull();
    expect(auth.setCookies).toEqual([]);
  });
});
