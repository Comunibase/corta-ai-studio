const PRIVATE_TEST_COOKIE = "corta_private_test";
const PRIVATE_TEST_SESSION_SECONDS = 8 * 60 * 60;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function signPrivateTestPayload(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesToHex(new Uint8Array(signature));
}

function readPrivateTestCookie(request: Request): string | null {
  const raw = request.headers.get("cookie") ?? "";
  for (const part of raw.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 1 || part.slice(0, separator).trim() !== PRIVATE_TEST_COOKIE) continue;
    try { return decodeURIComponent(part.slice(separator + 1).trim()); } catch { return null; }
  }
  return null;
}

export function getPrivateTestSecret(env: Record<string, string | undefined> = process.env): string | null {
  const secret = env["CORTA_PRIVATE_TEST_SECRET"]?.trim();
  return secret && secret.length >= 32 && secret.length <= 256 ? secret : null;
}

export function privateTestCookieName(): string {
  return PRIVATE_TEST_COOKIE;
}

export async function createPrivateTestCookie(secret: string, secure: boolean): Promise<string> {
  const expiresAt = Math.floor(Date.now() / 1000) + PRIVATE_TEST_SESSION_SECONDS;
  const payload = `${expiresAt}.${crypto.randomUUID()}`;
  const signature = await signPrivateTestPayload(payload, secret);
  return `${PRIVATE_TEST_COOKIE}=${encodeURIComponent(`${payload}.${signature}`)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${PRIVATE_TEST_SESSION_SECONDS}${secure ? "; Secure" : ""}`;
}

export function clearPrivateTestCookie(secure: boolean): string {
  return `${PRIVATE_TEST_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? "; Secure" : ""}`;
}

export async function hasValidPrivateTestSession(
  request: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<boolean> {
  const secret = getPrivateTestSecret(env);
  const token = readPrivateTestCookie(request);
  if (!secret || !token || token.length > 512) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expiresText, nonce, signature] = parts;
  if (!expiresText || !nonce || !/^[a-f0-9]{64}$/.test(signature ?? "") ||
      !/^\d{10}$/.test(expiresText) || !/^[0-9a-f-]{36}$/i.test(nonce)) return false;
  const expiresAt = Number(expiresText);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt > now + PRIVATE_TEST_SESSION_SECONDS + 60) return false;
  try {
    const expected = await signPrivateTestPayload(`${expiresText}.${nonce}`, secret);
    // Compare fixed-length hexadecimal signatures without an early exit.
    let difference = 0;
    for (let index = 0; index < expected.length; index += 1) {
      difference |= expected.charCodeAt(index) ^ (signature ?? "").charCodeAt(index);
    }
    return difference === 0;
  } catch {
    // A crypto runtime failure must not crash the entire API request. Fall back
    // to the regular Supabase session check in authenticateSupabaseRequest.
    return false;
  }
}

export function privateTestCredentialsMatch(
  supplied: string,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const expected = getPrivateTestSecret(env);
  if (!expected || supplied.length > 256) return false;
  const encoder = new TextEncoder();
  const left = encoder.encode(supplied);
  const right = encoder.encode(expected);
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  return difference === 0;
}

