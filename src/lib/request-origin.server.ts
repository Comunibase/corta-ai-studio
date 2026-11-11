/**
 * Best-effort browser CSRF check for unauthenticated endpoints.
 * This is not authentication: non-browser clients can forge headers.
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
  // Without Origin, require explicit Fetch Metadata from a same-origin browser
  // request. Missing metadata is not evidence that a request is same-origin.
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === null) return false;
  return fetchSite === "same-origin" || fetchSite === "none";
}
