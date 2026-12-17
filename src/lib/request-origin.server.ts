/**
 * Best-effort browser CSRF check for unauthenticated endpoints.
 * This is not authentication: non-browser clients can forge headers.
 */
export function isSameOriginBrowserRequest(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.origin !== origin) return false;
      const allowed = new Set<string>([new URL(request.url).origin]);
      // Atrás do proxy do preview, request.url pode trazer o host interno;
      // o endereço que o celular vê vem em host/x-forwarded-host.
      const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
      const host = forwardedHost || request.headers.get("host")?.trim();
      const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
      if (host) {
        allowed.add((forwardedProto || parsed.protocol.replace(":", "")) + "://" + host);
        allowed.add("https://" + host);
        allowed.add("http://" + host);
      }
      return allowed.has(parsed.origin);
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
