import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("./audio-stream", () => ({
  decodeToMonoChunks: vi.fn(async function* (
    _file: File,
    _signal?: AbortSignal,
    resume?: { startIndex: number; startTimestamp: number },
  ) {
    const firstIndex = resume?.startIndex ?? 0;
    for (let index = firstIndex; index < 4; index++) {
      yield {
        index,
        start: index * 15,
        end: (index + 1) * 15,
        samples: new Float32Array(16_000),
        silent: false,
      };
    }
  }),
}));

vi.mock("./motor-local", () => ({
  detectarMotorLocal: vi.fn(async () => ({
    status: "desconectado",
    whisper: { disponivel: false },
  })),
  lerTokenMotorLocal: vi.fn(() => "token"),
  transcreverPeloMotor: vi.fn(),
}));

import { decodeToMonoChunks } from "./audio-stream";
import { detectarMotorLocal, transcreverPeloMotor } from "./motor-local";
import { describeServerTranscribeError, transcribeVideo } from "./transcribe-client";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Passo 59: limite Groq e fallback servidor", () => {
  it("erro do servidor sem código vira pt-BR acionável, sem texto cru", () => {
    expect(describeServerTranscribeError(503, null, "IA não configurada.")).toContain(
      "não está configurado neste ambiente",
    );
    expect(describeServerTranscribeError(500, null, "upstream exploded org_x")).not.toContain(
      "org_x",
    );
    expect(describeServerTranscribeError(429, null, null)).toContain("continue de onde parou");
  });

  it("servidor não configurado (503) falha claro, sem repetir", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json(
        { error: { message: "servidor sem chave" }, code: "server_not_configured" },
        { status: 503 },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      transcribeVideo(
        new File(["video"], "video.mp4"),
        () => undefined,
        new AbortController().signal,
        {},
      ),
    ).rejects.toThrow("servidor sem chave");
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("Groq 429 espera, avisa no progresso e continua sem perder trechos", async () => {
    vi.useFakeTimers();
    try {
      let calls = 0;
      const fetchMock = vi.fn(async () => {
        calls++;
        if (calls === 1) {
          return Response.json(
            { error: { message: "Rate limit reached. Please try again in 2s." } },
            { status: 429, headers: { "retry-after": "2" } },
          );
        }
        return Response.json({ text: "trecho ok", segments: [] });
      });
      vi.stubGlobal("fetch", fetchMock);
      const messages: string[] = [];
      const completed: number[] = [];
      const promise = transcribeVideo(
        new File(["video"], "video.mp4"),
        (progress) => {
          if (progress.message) messages.push(progress.message);
        },
        new AbortController().signal,
        {
          groqApiKey: "gsk_teste",
          onChunkComplete: (chunk) => {
            completed.push(chunk.index);
          },
        },
      );
      await vi.advanceTimersByTimeAsync(120_000);
      const segments = await promise;
      expect(calls).toBe(5);
      expect(completed).toEqual([0, 1, 2, 3]);
      expect(segments.length).toBeGreaterThan(0);
      expect(messages.some((message) => message.includes("Aguardando o limite da Groq"))).toBe(
        true,
      );
    } finally {
      vi.useRealTimers();
    }
  });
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
    await expect(transcribeVideo(file, vi.fn(), new AbortController().signal)).rejects.toThrow(
      "invalid audio chunk",
    );

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(requestSignals).toHaveLength(3);
    expect(requestSignals.every((requestSignal) => requestSignal.aborted)).toBe(true);
  });
});

describe("transcribeVideo transient retries", () => {
  it("retries a transient HTTP 503 once and continues transcription", async () => {
    let firstRequest = true;
    const fetchMock = vi.fn(async () => {
      if (firstRequest) {
        firstRequest = false;
        return new Response(JSON.stringify({ error: { message: "temporarily unavailable" } }), {
          status: 503,
          headers: { "content-type": "application/json", "retry-after": "0" },
        });
      }
      return new Response(JSON.stringify({ text: "fala recuperada" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const segments = await transcribeVideo(
      new File(["video"], "video.mp4", { type: "video/mp4" }),
      vi.fn(),
      new AbortController().signal,
    );

    expect(fetchMock).toHaveBeenCalledTimes(5);
    expect(segments).toHaveLength(4);
    expect(segments.every((segment) => segment.text === "fala recuperada")).toBe(true);
  });
});

describe("transcribeVideo chunk resume", () => {
  it("reuses completed chunks and only sends unfinished audio windows", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "fala recuperada" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChunkComplete = vi.fn();
    const savedChunks = [
      { index: 0, start: 0, end: 15, segment: { start: 0, end: 15, text: "bloco zero salvo" } },
      { index: 1, start: 15, end: 30, segment: { start: 15, end: 30, text: "bloco um salvo" } },
      { index: 2, start: 30, end: 45, segment: { start: 30, end: 45, text: "bloco dois salvo" } },
    ];

    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    const segments = await transcribeVideo(file, vi.fn(), new AbortController().signal, {
      completedChunks: savedChunks,
      onChunkComplete,
    });

    expect(decodeToMonoChunks).toHaveBeenCalledWith(file, expect.any(AbortSignal), {
      startIndex: 2,
      startTimestamp: 30,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onChunkComplete).toHaveBeenCalledTimes(1);
    expect(segments).toEqual([
      { start: 0, end: 15, text: "bloco zero salvo" },
      { start: 15, end: 30, text: "bloco um salvo" },
      { start: 30, end: 45, text: "bloco dois salvo" },
      { start: 45, end: 60, text: "fala recuperada" },
    ]);
  });

  it("does not seek past a missing earlier checkpoint block", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "bloco novo" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChunkComplete = vi.fn();
    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    const segments = await transcribeVideo(file, vi.fn(), new AbortController().signal, {
      completedChunks: [
        { index: 1, start: 15, end: 30, segment: { start: 15, end: 30, text: "bloco um salvo" } },
        { index: 2, start: 30, end: 45, segment: { start: 30, end: 45, text: "bloco dois salvo" } },
      ],
      onChunkComplete,
    });

    expect(decodeToMonoChunks).toHaveBeenCalledWith(file, expect.any(AbortSignal), undefined);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onChunkComplete).toHaveBeenCalledTimes(2);
    expect(segments).toEqual([
      { start: 0, end: 15, text: "bloco novo" },
      { start: 15, end: 30, text: "bloco um salvo" },
      { start: 30, end: 45, text: "bloco dois salvo" },
      { start: 45, end: 60, text: "bloco novo" },
    ]);
  });

  it("waits for checkpoint persistence callbacks before resolving the transcription", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "fala salva" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    let releasePersistence!: () => void;
    const persistenceGate = new Promise<void>((resolve) => {
      releasePersistence = resolve;
    });
    const persistedIndexes: number[] = [];
    const onChunkComplete = vi.fn(async (chunk: { index: number }) => {
      persistedIndexes.push(chunk.index);
      await persistenceGate;
    });
    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    let settled = false;
    const transcription = transcribeVideo(file, vi.fn(), new AbortController().signal, {
      onChunkComplete,
    }).finally(() => {
      settled = true;
    });

    await vi.waitFor(() => expect(onChunkComplete).toHaveBeenCalledTimes(3));
    expect(settled).toBe(false);
    releasePersistence();
    const segments = await transcription;

    expect(onChunkComplete).toHaveBeenCalledTimes(4);
    expect(persistedIndexes.sort()).toEqual([0, 1, 2, 3]);
    expect(segments).toHaveLength(4);
  });

  it("reuses timestamp-matched checkpoints when the legacy decoder starts from the beginning", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "fala nova" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChunkComplete = vi.fn();
    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    const segments = await transcribeVideo(file, vi.fn(), new AbortController().signal, {
      completedChunks: [
        { index: 0, start: 0, end: 15, segment: null },
        { index: 1, start: 15, end: 30, segment: { start: 15, end: 30, text: "bloco um salvo" } },
        { index: 2, start: 30, end: 45, segment: { start: 30, end: 45, text: "bloco dois salvo" } },
      ],
      onChunkComplete,
    });

    // OfflineAudioContext fallback decodes from time zero; only matching,
    // timestamp-aligned windows are reused and the unfinished tail is sent.
    expect(decodeToMonoChunks).toHaveBeenCalledWith(file, expect.any(AbortSignal), undefined);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onChunkComplete).toHaveBeenCalledTimes(1);
    expect(onChunkComplete).toHaveBeenCalledWith({
      index: 3,
      start: 45,
      end: 60,
      segment: { start: 45, end: 60, text: "fala nova" },
    });
    expect(segments).toEqual([
      { start: 15, end: 30, text: "bloco um salvo" },
      { start: 30, end: 45, text: "bloco dois salvo" },
      { start: 45, end: 60, text: "fala nova" },
    ]);
  });

  it("retranscribes a saved chunk when its timestamps no longer align", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "novo áudio" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChunkComplete = vi.fn();
    await transcribeVideo(
      new File(["video"], "video.mp4", { type: "video/mp4" }),
      vi.fn(),
      new AbortController().signal,
      {
        completedChunks: [
          { index: 0, start: 0, end: 14, segment: { start: 0, end: 14, text: "antigo" } },
        ],
        onChunkComplete,
      },
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(onChunkComplete).toHaveBeenCalledTimes(4);
  });
  it("reuses timestamp-aligned and silent checkpoints when the fallback decodes from time zero", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(JSON.stringify({ text: "fala nova" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const onChunkComplete = vi.fn();
    const fallbackChunks = [
      { index: 0, start: 0, end: 15, samples: new Float32Array(16_000), silent: true },
      { index: 1, start: 15, end: 30, samples: new Float32Array(16_000), silent: false },
      { index: 2, start: 30, end: 45, samples: new Float32Array(16_000), silent: true },
      { index: 3, start: 45, end: 60, samples: new Float32Array(16_000), silent: false },
    ];
    vi.mocked(decodeToMonoChunks).mockImplementation(async function* () {
      // OfflineAudioContext cannot seek, so this fallback yields from time zero.
      yield* fallbackChunks;
    });

    const file = new File(["video"], "video.mp4", { type: "video/mp4" });
    const segments = await transcribeVideo(file, vi.fn(), new AbortController().signal, {
      completedChunks: [
        { index: 0, start: 0, end: 15, segment: null },
        { index: 1, start: 15, end: 30, segment: { start: 15, end: 30, text: "fala salva" } },
      ],
      onChunkComplete,
    });

    expect(decodeToMonoChunks).toHaveBeenCalledWith(file, expect.any(AbortSignal), {
      startIndex: 1,
      startTimestamp: 15,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(onChunkComplete).toHaveBeenCalledTimes(2);
    expect(onChunkComplete).toHaveBeenCalledWith({
      index: 2,
      start: 30,
      end: 45,
      segment: null,
    });
    expect(onChunkComplete).toHaveBeenCalledWith({
      index: 3,
      start: 45,
      end: 60,
      segment: { start: 45, end: 60, text: "fala nova" },
    });
    expect(segments).toEqual([
      { start: 15, end: 30, text: "fala salva" },
      { start: 45, end: 60, text: "fala nova" },
    ]);
  });
});

describe("Passo 64b: transcricao em pedacos com timeout e troca de caminho", () => {
  const arquivo = () => new File(["video"], "video.mp4", { type: "video/mp4" });
  beforeEach(() => {
    vi.mocked(transcreverPeloMotor).mockClear();
    vi.mocked(decodeToMonoChunks).mockImplementation(async function* (
      _file: File,
      _signal?: AbortSignal,
      resume?: { startIndex: number; startTimestamp: number },
    ) {
      const firstIndex = resume?.startIndex ?? 0;
      for (let index = firstIndex; index < 4; index++) {
        yield {
          index,
          start: index * 15,
          end: (index + 1) * 15,
          samples: new Float32Array(16_000),
          silent: false,
        };
      }
    } as never);
  });
  const motorConectado = () =>
    vi.mocked(detectarMotorLocal).mockResolvedValue({
      status: "conectado",
      whisper: { disponivel: true },
    } as never);

  it("motor recebe pedacos, nao o arquivo inteiro, com progresso 0/N", async () => {
    motorConectado();
    vi.mocked(transcreverPeloMotor).mockImplementation(
      async ({ nomeArquivo }) =>
        ({
          segments: [{ start: 0, end: 10, text: "fala " + nomeArquivo }],
        }) as never,
    );
    const fetchMock = vi.fn(async () => Response.json({ text: "nao era para usar" }));
    vi.stubGlobal("fetch", fetchMock);
    const progressos: { done: number; total: number }[] = [];
    const segments = await transcribeVideo(
      arquivo(),
      (p) => progressos.push({ done: p.done, total: p.total }),
      new AbortController().signal,
    );
    expect(transcreverPeloMotor).toHaveBeenCalledTimes(4);
    expect(vi.mocked(transcreverPeloMotor).mock.calls[0]?.[0].nomeArquivo).toBe("chunk-0.wav");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(segments.map((s) => s.start)).toEqual([0, 15, 30, 45]);
    expect(progressos.some((p) => p.done === 4 && p.total === 4)).toBe(true);
  });

  it("motor travado estoura o teto do trecho e troca para o servidor", async () => {
    motorConectado();
    vi.mocked(transcreverPeloMotor).mockImplementation(
      ({ signal }) =>
        new Promise((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("Aborted", "AbortError")),
          );
        }) as never,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ text: "pelo servidor" })),
    );
    const mensagens: string[] = [];
    const segments = await transcribeVideo(
      arquivo(),
      (p) => {
        if (p.message) mensagens.push(p.message);
      },
      new AbortController().signal,
      { timeoutsMs: { motor: 20 } },
    );
    expect(transcreverPeloMotor).toHaveBeenCalledTimes(1);
    expect(segments).toHaveLength(4);
    expect(segments[0]?.text).toBe("pelo servidor");
    expect(mensagens.some((m) => m.includes("trocando de caminho"))).toBe(true);
  });

  it("Groq falhando troca para o servidor no mesmo trecho", async () => {
    vi.mocked(detectarMotorLocal).mockResolvedValue({
      status: "desconectado",
      whisper: { disponivel: false },
    } as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) =>
        String(url).includes("groq")
          ? Response.json({ error: { message: "chave invalida" } }, { status: 401 })
          : Response.json({ text: "servidor salvou" }),
      ),
    );
    const segments = await transcribeVideo(arquivo(), vi.fn(), new AbortController().signal, {
      groqApiKey: "gsk_teste",
      completedChunks: [1, 2, 3].map((index) => ({
        index,
        start: index * 15,
        end: (index + 1) * 15,
        segment: { start: index * 15, end: (index + 1) * 15, text: "salvo" },
      })),
    });
    expect(segments).toHaveLength(4);
    expect(segments[0]?.text).toBe("servidor salvou");
  });

  it("todos os caminhos falhando dao erro claro com o trecho", async () => {
    motorConectado();
    vi.mocked(transcreverPeloMotor).mockRejectedValue(new Error("motor caiu") as never);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ error: "trecho ruim" }, { status: 400 })),
    );
    await expect(
      transcribeVideo(arquivo(), vi.fn(), new AbortController().signal, {
        timeoutsMs: { motor: 20 },
      }),
    ).rejects.toThrow("Nao consegui transcrever o trecho 1");
  });

  it("retomada reaproveita trecho salvo e nao chama o motor para ele", async () => {
    motorConectado();
    vi.mocked(transcreverPeloMotor).mockImplementation(
      async ({ nomeArquivo }) =>
        ({
          segments: [{ start: 0, end: 10, text: "fala " + nomeArquivo }],
        }) as never,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ text: "nao era para usar" })),
    );
    const segments = await transcribeVideo(arquivo(), vi.fn(), new AbortController().signal, {
      completedChunks: [
        { index: 0, start: 0, end: 15, segment: { start: 0, end: 15, text: "ja estava salvo" } },
      ],
    });
    const nomes = vi.mocked(transcreverPeloMotor).mock.calls.map((c) => c[0].nomeArquivo);
    expect(nomes).toEqual(["chunk-1.wav", "chunk-2.wav", "chunk-3.wav"]);
    expect(segments[0]?.text).toBe("ja estava salvo");
    expect(segments).toHaveLength(4);
  });
});
