type QuotaAction = "transcription" | "clip_selection" | "youtube_analysis";

export type QuotaResult =
  | { ok: true; remainingUnits: number; remainingRequests: number }
  | { ok: false; reason: "exceeded" | "unavailable" };

const LIMITS: Record<QuotaAction, { guestUnits: number; guestRequests: number; accountUnits: number; accountRequests: number }> = {
  // Audio seconds per UTC day; 10 minutes for guests, 60 minutes for accounts.
  transcription: { guestUnits: 600, guestRequests: 60, accountUnits: 3_600, accountRequests: 300 },
  // Number of AI clip-selection operations per UTC day.
  clip_selection: { guestUnits: 5, guestRequests: 5, accountUnits: 30, accountRequests: 30 },
  youtube_analysis: { guestUnits: 2, guestRequests: 2, accountUnits: 10, accountRequests: 10 },
};

export async function consumeAiQuota(
  userId: string,
  action: QuotaAction,
  units: number,
  isAnonymous: boolean,
  fetcher: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<QuotaResult> {
  const url = env["SUPABASE_URL"]?.trim().replace(/\/$/, "");
  const serviceRoleKey = env["SUPABASE_SERVICE_ROLE_KEY"]?.trim();
  if (!url || !serviceRoleKey || !userId || !Number.isSafeInteger(units) || units < 1) {
    return { ok: false, reason: "unavailable" };
  }

  const limits = LIMITS[action];
  if (!limits) return { ok: false, reason: "unavailable" };
  const dailyLimit = isAnonymous ? limits.guestUnits : limits.accountUnits;
  const dailyRequestLimit = isAnonymous ? limits.guestRequests : limits.accountRequests;

  try {
    const response = await fetcher(`${url}/rest/v1/rpc/consume_corta_ai_quota`, {
      method: "POST",
      headers: {
        apikey: serviceRoleKey,
        authorization: `Bearer ${serviceRoleKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        p_user_id: userId,
        p_action: action,
        p_units: units,
        p_daily_limit: dailyLimit,
        p_daily_request_limit: dailyRequestLimit,
      }),
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) return { ok: false, reason: "unavailable" };
    const raw: unknown = await response.json();
    const payload = Array.isArray(raw) ? raw[0] : raw;
    if (!payload || typeof payload !== "object" ||
        typeof (payload as { allowed?: unknown }).allowed !== "boolean" ||
        typeof (payload as { remaining_units?: unknown }).remaining_units !== "number" ||
        typeof (payload as { remaining_requests?: unknown }).remaining_requests !== "number") {
      return { ok: false, reason: "unavailable" };
    }
    const result = payload as { allowed: boolean; remaining_units: number; remaining_requests: number };
    return result.allowed
      ? { ok: true, remainingUnits: result.remaining_units, remainingRequests: result.remaining_requests }
      : { ok: false, reason: "exceeded" };
  } catch {
    // Fail closed: AI must not run when persistent quota enforcement is unavailable.
    return { ok: false, reason: "unavailable" };
  }
}
