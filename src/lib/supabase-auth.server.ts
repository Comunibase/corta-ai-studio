const ACCESS_COOKIE = "corta_access_token";
const REFRESH_COOKIE = "corta_refresh_token";
const SESSION_MAX_AGE = 60 * 60;
const REFRESH_MAX_AGE = 60 * 60 * 24 * 30;

export type SupabaseUser = { id: string; email?: string; isAnonymous: boolean };

export function getSupabaseAuthConfig(env: Record<string, string | undefined> = process.env) {
  const url = env["SUPABASE_URL"]?.trim().replace(/\/$/, "");
  const anonKey = env["SUPABASE_ANON_KEY"]?.trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    const isLocalHttp = parsed.protocol === "http:" && (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    // Production configuration must point to one real Supabase project host,
    // not merely any hostname containing the text "supabase.co".
    const isSupabaseHttps = parsed.protocol === "https:" && /^[a-z0-9-]+\.supabase\.co$/i.test(parsed.hostname);
    if (!isLocalHttp && !isSupabaseHttps) return null;
    // This setting must identify only the project origin. Reject credentials,
    // paths, query strings and fragments rather than silently targeting a
    // different endpoint or carrying unexpected data into auth requests.
    if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

function parseCookies(header: string | null): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of (header ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1) continue;
    const name = part.slice(0, separator).trim();
    const raw = part.slice(separator + 1).trim();
    try { cookies.set(name, decodeURIComponent(raw)); } catch { /* Ignore malformed cookie values. */ }
  }
  return cookies;
}

export function readSupabaseSession(request: Request) {
  const cookies = parseCookies(request.headers.get("cookie"));
  return {
    accessToken: cookies.get(ACCESS_COOKIE) ?? null,
    refreshToken: cookies.get(REFRESH_COOKIE) ?? null,
  };
}

function cookie(name: string, value: string, maxAge: number, secure: boolean) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
}

export function createSupabaseSessionCookies(
  session: { access_token: string; refresh_token: string; expires_in?: number },
  secure: boolean,
): string[] {
  const requestedAge = typeof session.expires_in === "number" && Number.isFinite(session.expires_in) && session.expires_in > 0
    ? session.expires_in
    : SESSION_MAX_AGE;
  const accessAge = Math.max(60, Math.min(requestedAge, SESSION_MAX_AGE));
  return [
    cookie(ACCESS_COOKIE, session.access_token, accessAge, secure),
    cookie(REFRESH_COOKIE, session.refresh_token, REFRESH_MAX_AGE, secure),
  ];
}

export function clearSupabaseSessionCookies(secure: boolean): string[] {
  return [
    cookie(ACCESS_COOKIE, "", 0, secure),
    cookie(REFRESH_COOKIE, "", 0, secure),
  ];
}

export async function verifySupabaseAccessToken(
  accessToken: string,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<SupabaseUser | null> {
  const config = getSupabaseAuthConfig(env);
  if (!config || !accessToken.trim() || accessToken.length > 8_192) return null;
  try {
    const response = await fetcher(`${config.url}/auth/v1/user`, {
      method: "GET",
      headers: { apikey: config.anonKey, authorization: `Bearer ${accessToken}` },
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    const user: unknown = await response.json();
    if (!user || typeof user !== "object" || typeof (user as { id?: unknown }).id !== "string") return null;
    return { id: (user as { id: string }).id, ...(typeof (user as { email?: unknown }).email === "string" ? { email: (user as { email: string }).email } : {}), isAnonymous: (user as { is_anonymous?: unknown }).is_anonymous === true };
  } catch {
    return null;
  }
}

export async function refreshSupabaseSession(
  refreshToken: string,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
) {
  const config = getSupabaseAuthConfig(env);
  if (!config || !refreshToken.trim() || refreshToken.length > 8_192) return null;
  try {
    const response = await fetcher(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { apikey: config.anonKey, "content-type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return null;
    const session: unknown = await response.json();
    if (!session || typeof session !== "object" ||
        typeof (session as { access_token?: unknown }).access_token !== "string" ||
        typeof (session as { refresh_token?: unknown }).refresh_token !== "string" ||
        !(session as { access_token: string }).access_token.trim() ||
        !(session as { refresh_token: string }).refresh_token.trim() ||
        (session as { access_token: string }).access_token.length > 8_192 ||
        (session as { refresh_token: string }).refresh_token.length > 8_192 ||
        ((session as { expires_in?: unknown }).expires_in !== undefined &&
          (typeof (session as { expires_in?: unknown }).expires_in !== "number" ||
            !Number.isFinite((session as { expires_in: number }).expires_in) ||
            (session as { expires_in: number }).expires_in <= 0))) return null;
    return session as { access_token: string; refresh_token: string; expires_in?: number };
  } catch {
    return null;
  }
}


/**
 * Revokes only the current Supabase session. This is best-effort: callers must
 * still clear local cookies when the provider is unavailable or the token is
 * already invalid.
 */
export async function revokeSupabaseSession(
  accessToken: string,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const config = getSupabaseAuthConfig(env);
  if (!config || !accessToken.trim() || accessToken.length > 8_192) return false;
  try {
    const response = await fetcher(`${config.url}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: {
        apikey: config.anonKey,
        authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(3_000),
    });
    return response.ok;
  } catch {
    // Logout must remain available even if the provider times out or is offline.
    return false;
  }
}



export async function createSupabaseAnonymousSession(
  captchaToken?: string,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<{ access_token: string; refresh_token: string; expires_in?: number } | null> {
  const config = getSupabaseAuthConfig(env);
  if (!config || (captchaToken !== undefined && (captchaToken.length < 1 || captchaToken.length > 4_096))) return null;
  try {
    const response = await fetcher(`${config.url}/auth/v1/signup`, {
      method: "POST",
      headers: { apikey: config.anonKey, "content-type": "application/json" },
      body: JSON.stringify({
        data: {},
        ...(captchaToken ? { gotrue_meta_security: { captcha_token: captchaToken } } : {}),
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object") return null;
    const session = payload as {
      access_token?: unknown;
      refresh_token?: unknown;
      expires_in?: unknown;
      user?: { is_anonymous?: unknown };
    };
    if (typeof session.access_token !== "string" || !session.access_token.trim() ||
        session.access_token.length > 8_192 ||
        typeof session.refresh_token !== "string" || !session.refresh_token.trim() ||
        session.refresh_token.length > 8_192 ||
        session.user?.is_anonymous !== true ||
        (session.expires_in !== undefined &&
          (typeof session.expires_in !== "number" || !Number.isFinite(session.expires_in) || session.expires_in <= 0))) {
      return null;
    }
    return {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      ...(typeof session.expires_in === "number" ? { expires_in: session.expires_in } : {}),
    };
  } catch {
    return null;
  }
}

export async function authenticateSupabaseRequest(
  request: Request,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
) {
  const session = readSupabaseSession(request);
  let user = session.accessToken ? await verifySupabaseAccessToken(session.accessToken, fetcher, env) : null;
  let refreshed: Awaited<ReturnType<typeof refreshSupabaseSession>> = null;
  if (!user && session.refreshToken) {
    refreshed = await refreshSupabaseSession(session.refreshToken, fetcher, env);
    if (refreshed) user = await verifySupabaseAccessToken(refreshed.access_token, fetcher, env);
  }
  if (!user) {
    // Remove stale/invalid session cookies so every subsequent request does not
    // repeatedly attempt verification or refresh with revoked credentials.
    const hadSessionCookie = Boolean(session.accessToken || session.refreshToken);
    return {
      user: null,
      setCookies: hadSessionCookie
        ? clearSupabaseSessionCookies(new URL(request.url).protocol === "https:")
        : [],
    };
  }
  return {
    user,
    setCookies: refreshed
      ? createSupabaseSessionCookies(refreshed, new URL(request.url).protocol === "https:")
      : [],
  };
}
