/**
 * Best-effort browser CSRF check for unauthenticated endpoints.
 * This is not authentication: non-browser clients may omit both headers.
 */
export function isSameOriginBrowserRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      return parsed.origin === origin && parsed.origin === new URL(request.url).origin;
    } catch {
      return false;
    }
  }
  return request.headers.get("sec-fetch-site") !== "cross-site";
}
