/** Small, bounded retry policy for transient upstream failures. */
export const MAX_TRANSIENT_RETRIES = 2;
export const MAX_RETRY_AFTER_MS = 5_000;

export function getRetryDelayMs(attempt: number, retryAfter: string | null, now = Date.now()): number {
  const fallback = Math.min(500 * 2 ** Math.max(0, attempt), 2_000);
  if (!retryAfter) return fallback;

  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && retryAfter.trim() !== "") {
    return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, Math.round(seconds * 1_000)));
  }

  const date = Date.parse(retryAfter);
  if (!Number.isFinite(date)) return fallback;
  return Math.min(MAX_RETRY_AFTER_MS, Math.max(0, date - now));
}
