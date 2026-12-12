import { describe, expect, it, vi } from "vitest";

import {
  UserGeminiError,
  describeUserGeminiError,
  findClipsWithUserGeminiKey,
  suggestHookPhraseWithUserGeminiKey,
} from "./user-gemini-client";

const consent = { acceptedFreeTierDataUse: true, videoVisibility: "test" } as const;

function geminiResponse(payload: unknown, status = 200) {
  return new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }],
    }),
    { status },
  );
}

describe("findClipsWithUserGeminiKey", () => {
  it("chama Gemini direto com chave no cabeçalho e finaliza cortes", async () => {
    const fetcher = vi.fn(async () =>
      geminiResponse({
        clips: [
          {
            title: "Momento",
            hook: "Olha isso",
            start: 10,
            end: 40,
            score: 90,
            reason: "forte",
            hashtags: ["#tema", "#cortes", "#shorts"],
          },
        ],
      }),
    );
    const clips = await findClipsWithUserGeminiKey(
      {
        duration: 120,
        segments: [{ start: 0, end: 120, text: "fala" }],
        minClipSeconds: 15,
        maxClipSeconds: 60,
        maxClips: 12,
      },
      consent,
      "AIza-segredo",
      fetcher as typeof fetch,
    );
    expect(clips).toHaveLength(1);
    expect(clips[0]!.id).toBeTruthy();
    expect(clips[0]!.start).toBe(10);
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("gemini-3.5-flash-lite:generateContent");
    expect(url).not.toContain("AIza-segredo");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIza-segredo");
  });
  it.each([403, 429, 500])("erro HTTP %s vira mensagem em português sem chave", async (status) => {
    const fetcher = vi.fn(async () => new Response("AIza-segredo", { status }));
    const promise = findClipsWithUserGeminiKey(
      { duration: 120, segments: [{ start: 0, end: 120, text: "fala" }] },
      consent,
      "AIza-segredo",
      fetcher as typeof fetch,
    );
    await expect(promise).rejects.toBeInstanceOf(UserGeminiError);
    await expect(promise).rejects.not.toThrow(/AIza-segredo/);
  });
  it("sem cortes válidos avisa em português", async () => {
    const fetcher = vi.fn(async () => geminiResponse({ clips: [] }));
    await expect(
      findClipsWithUserGeminiKey(
        { duration: 120, segments: [{ start: 0, end: 120, text: "fala" }] },
        consent,
        "AIza-x",
        fetcher as typeof fetch,
      ),
    ).rejects.toThrow(/Não encontrei bons trechos/);
  });
});

describe("ganchos com chave do usuário", () => {
  it("sugere gancho de texto direto no Gemini", async () => {
    const fetcher = vi.fn(async () => geminiResponse({ hookPhrase: "Você não vai acreditar" }));
    const result = await suggestHookPhraseWithUserGeminiKey(
      { transcript: "fala do corte" },
      "AIza-segredo",
      fetcher as typeof fetch,
    );
    expect(result.hookPhrase).toBe("Você não vai acreditar");
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain("AIza-segredo");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("AIza-segredo");
  });
});
