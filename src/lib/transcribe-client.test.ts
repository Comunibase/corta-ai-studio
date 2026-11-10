import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("./audio", () => ({
  decodeToMono: vi.fn(async () => new Float32Array(16_000)),
  chunkPcm: vi.fn(() =>
    Array.from({ length: 4 }, (_, index) => ({
      index,
      start: index * 15,
      end: (index + 1) * 15,
      samples: new Float32Array(16_000),
      silent: false,
    })),
  ),
  encodeWav: vi.fn(() => new Blob(["audio"], { type: "audio/wav" })),
}));

import { transcribeVideo } from "./transcribe-client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("transcribeVideo cancellation", () => {
  it("aborts other in-flight chunk requests when one chunk fails", async () => {
    const requestSignals: AbortSignal[] = [];
    let requestIndex = 0;
    const fetchMock = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const index = requestIndex++;
      const requestSignal = init?.signal as AbortSignal;
      requestSignals.push(requestSignal);

      if (index === 0) {
        return Promise.resolve({
          ok: false,
          status: 400,
          headers: new Headers(),
          json: async () => ({ error: { message: "invalid audio chunk" } }),
        } as Response);
      }
      return new Promise<Response>((_resolve, reject) => {
        const abort = () => reject(new DOMException("Aborted", "AbortError"));
        if (requestSignal.aborted) abort();
        else requestSignal.addEventListener("abort", abort, { once: true });
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    await expect(transcribeVideo(file, vi.fn(), new AbortController().signal)).rejects.toThrow("invalid audio chunk");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestSignals).toHaveLength(3);
    expect(requestSignals.every((requestSignal) => requestSignal.aborted)).toBe(true);
  });
});
