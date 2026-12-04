import { describe, expect, it, vi } from "vitest";

import { consumeAiQuota } from "./transcription-quota.server";

const env = {
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-secret",
};

describe("consumeAiQuota", () => {
  it("sends guest transcription limits to the private server RPC", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([{
      allowed: true,
      remaining_units: 580,
      remaining_requests: 59,
    }]));
    await expect(consumeAiQuota("user-1", "transcription", 20, true, fetcher, env))
      .resolves.toEqual({ ok: true, remainingUnits: 580, remainingRequests: 59 });
    expect(fetcher).toHaveBeenCalledWith(
      "https://project.supabase.co/rest/v1/rpc/consume_corta_ai_quota",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          apikey: "server-only-secret",
          authorization: "Bearer server-only-secret",
        }),
        body: JSON.stringify({
          p_user_id: "user-1",
          p_action: "transcription",
          p_units: 20,
          p_daily_limit: 600,
          p_daily_request_limit: 60,
        }),
      }),
    );
  });

  it("uses a larger daily quota for a verified permanent account", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([{
      allowed: true,
      remaining_units: 3_500,
      remaining_requests: 299,
    }]));
    await consumeAiQuota("user-2", "transcription", 100, false, fetcher, env);
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toMatchObject({
      p_daily_limit: 3_600,
      p_daily_request_limit: 300,
    });
  });

  it("returns exceeded when the atomic database quota denies the request", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(Response.json([{
      allowed: false,
      remaining_units: 0,
      remaining_requests: 0,
    }]));
    await expect(consumeAiQuota("user-1", "transcription", 20, true, fetcher, env))
      .resolves.toEqual({ ok: false, reason: "exceeded" });
  });

  it("fails closed when quota secrets, storage, or response data are unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(consumeAiQuota("user-1", "transcription", 20, true, fetcher, {}))
      .resolves.toEqual({ ok: false, reason: "unavailable" });
    await expect(consumeAiQuota("user-1", "transcription", 20, true,
      vi.fn<typeof fetch>().mockRejectedValue(new Error("offline")), env))
      .resolves.toEqual({ ok: false, reason: "unavailable" });
    await expect(consumeAiQuota("user-1", "transcription", 20, true,
      vi.fn<typeof fetch>().mockResolvedValue(Response.json({ malformed: true })), env))
      .resolves.toEqual({ ok: false, reason: "unavailable" });
  });
});
