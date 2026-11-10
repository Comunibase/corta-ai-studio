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

  // "same-site" is not necessarily "same-origin" (e.g. sibling subdomains).
  // When Fetch Metadata is present, accept only the two browser states that
  // cannot represent a cross-origin form submission.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === null) return true; // Legacy/non-browser clients; not authentication.
  return fetchSite === "same-origin" || fetchSite === "none";
}
