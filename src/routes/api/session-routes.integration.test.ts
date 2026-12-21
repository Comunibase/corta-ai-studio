import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  privateSecret: "private-test-secret-that-is-long-enough-32",
  validPrivateKey: "private-test-secret-that-is-long-enough-32",
  authConfig: { url: "https://supabase.example", anonKey: "test-anon-key" } as { url: string; anonKey: string } | null,
}));

vi.mock("@/lib/request-origin.server", () => ({
  isSameOriginBrowserRequest: vi.fn(() => true),
}));

vi.mock("@/lib/private-test-session.server", () => ({
  clearPrivateTestCookie: vi.fn(() => "corta_private_test=; Max-Age=0"),
  createPrivateTestCookie: vi.fn(async () => "corta_private_test=signed-session; HttpOnly"),
  getPrivateTestSecret: vi.fn(() => state.privateSecret),
  hasValidPrivateTestSession: vi.fn(async () => true),
  privateTestCredentialsMatch: vi.fn((key: string) => key === state.validPrivateKey),
}));

vi.mock("@/lib/supabase-auth.server", () => ({
  createSupabaseSessionCookies: vi.fn(() => ["sb-access-token=access; HttpOnly", "sb-refresh-token=refresh; HttpOnly"]),
  getSupabaseAuthConfig: vi.fn(() => state.authConfig),
}));

import { Route as TestSessionRoute } from "@/routes/api/test-session";
import { Route as LoginRoute } from "@/routes/api/auth/login";

type PostRoute = {
  options: {
    server: {
      handlers: {
        POST: (context: { request: Request }) => Promise<Response>;
      };
    };
  };
};

function postHandler(route: unknown) {
  return (route as PostRoute).options.server.handlers.POST;
}

const testSession = postHandler(TestSessionRoute);
const login = postHandler(LoginRoute);

function jsonRequest(path: string, body: unknown) {
  return new Request(`https://studio.example${path}`, {
    method: "POST",
    headers: {
      origin: "https://studio.example",
      "sec-fetch-site": "same-origin",
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  state.privateSecret = "private-test-secret-that-is-long-enough-32";
  state.validPrivateKey = "private-test-secret-that-is-long-enough-32";
  state.authConfig = { url: "https://supabase.example", anonKey: "test-anon-key" };
});

describe("bounded-body route decoding", () => {
  it("decodes the private operator session request and issues its signed cookie", async () => {
    const response = await testSession({
      request: jsonRequest("/api/test-session", { key: state.validPrivateKey }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(response.headers.get("set-cookie")).toContain("corta_private_test=signed-session");
  });

  it("returns 504 when private-session body reading reaches its server timeout", async () => {
    const timeout = new AbortController();
    timeout.abort();
    vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(timeout.signal);

    const response = await testSession({
      request: jsonRequest("/api/test-session", { key: state.validPrivateKey }),
    });

    expect(response.status).toBe(504);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("tempo limite") });
  });

  it("decodes login JSON before forwarding credentials to Supabase", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({
      access_token: "access-token",
      refresh_token: "refresh-token",
      expires_in: 3600,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await login({
      request: jsonRequest("/api/auth/login", { email: " operator@example.com ", password: "correct-password" }),
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      email: "operator@example.com",
      password: "correct-password",
    });
    expect(response.headers.get("set-cookie")).toContain("sb-access-token=access");
  });

  it("keeps login disabled while the private operator mode is configured", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const response = await login({
      request: jsonRequest("/api/auth/login", { email: "operator@example.com", password: "password" }),
    });

    expect(response.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("rejects non-JSON login bodies without contacting Supabase and disables caching", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://studio.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://studio.example",
        "sec-fetch-site": "same-origin",
        "content-type": "text/plain",
      },
      body: "email=operator@example.com",
    });

    const response = await login({ request });

    expect(response.status).toBe(415);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects oversized login JSON without Content-Length", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const request = jsonRequest("/api/auth/login", {
      email: "operator@example.com",
      password: "correct-password",
      padding: "x".repeat(9_000),
    });

    expect(request.headers.get("content-length")).toBeNull();
    const response = await login({ request });

    expect(response.status).toBe(413);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects malformed login JSON without contacting Supabase", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://studio.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://studio.example",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: "{",
    });

    const response = await login({ request });

    expect(response.status).toBe(400);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 499 for a cancelled login request without contacting Supabase", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const request = new Request("https://studio.example/api/auth/login", {
      method: "POST",
      headers: {
        origin: "https://studio.example",
        "sec-fetch-site": "same-origin",
        "content-type": "application/json",
      },
      body: JSON.stringify({ email: "operator@example.com", password: "correct-password" }),
      signal: controller.signal,
    });
    controller.abort();

    const response = await login({ request });

    expect(response.status).toBe(499);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("marks successful login responses as non-cacheable", async () => {
    state.privateSecret = "";
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => Response.json({
      access_token: "access-token",
      refresh_token: "refresh-token",
      expires_in: 3600,
    }));
    vi.stubGlobal("fetch", fetchMock);

    const response = await login({
      request: jsonRequest("/api/auth/login", { email: "operator@example.com", password: "correct-password" }),
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

});
