import { afterEach, describe, expect, it, vi } from "vitest";
import { isStorageQuotaError } from "./storage-errors";

import { canDeleteLocalJob, canResumeLocalJob, deleteLocalJob, listLocalJobs, saveLocalJob, validateLocalJob, inspectLocalJobs, withLocalJobLock, type LocalJob } from "./local-jobs";

afterEach(() => vi.unstubAllGlobals());

function makeJob(overrides: Partial<LocalJob> = {}): LocalJob {
  const now = Date.now();
  return {
    id: "job-1",
    fileName: "video.mp4",
    file: new Blob([new Uint8Array([1, 2, 3])], { type: "video/mp4" }),
    duration: 60,
    goal: "",
    stage: "decoding",
    status: "processing",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("defensive handling of malformed local job rows", () => {
  it("rejects null records and null nested transcript/chunk/cut entries", () => {
    const base = makeJob();
    expect(() => validateLocalJob(null as never)).toThrow("Identificação do trabalho inválida.");
    expect(() => validateLocalJob({ ...base, segments: [null] as never })).toThrow("Trecho de transcrição inválido.");
    expect(() => validateLocalJob({ ...base, completedChunks: [null] as never })).toThrow("Bloco de transcrição concluído inválido.");
    expect(() => validateLocalJob({ ...base, clips: [null] as never })).toThrow("Resultado de corte inválido.");
  });
});

describe("local job database connection recovery", () => {
  it("rejects a blocked open request and closes a connection that succeeds later", async () => {
    const database = { close: vi.fn(), onversionchange: null as ((event: IDBVersionChangeEvent) => void) | null };
    const request: {
      result: typeof database;
      onblocked: ((event: Event) => void) | null;
      onsuccess: ((event: Event) => void) | null;
      onerror: ((event: Event) => void) | null;
      onupgradeneeded: ((event: IDBVersionChangeEvent) => void) | null;
    } = {
      result: database,
      onblocked: null,
      onsuccess: null,
      onerror: null,
      onupgradeneeded: null,
    };
    vi.stubGlobal("indexedDB", { open: vi.fn(() => request) });

    const pending = listLocalJobs();
    request.onblocked?.(new Event("blocked"));
    await expect(pending).rejects.toThrow(
      "Os trabalhos estão ocupados em outra aba. Feche as outras abas e tente novamente.",
    );

    request.onsuccess?.(new Event("success"));
    expect(database.close).toHaveBeenCalledOnce();
  });
});

describe("local resumable jobs", () => {
  it("reports when IndexedDB is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(listLocalJobs()).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(deleteLocalJob("job-1")).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
    await expect(saveLocalJob(makeJob())).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
  });

  it("rejects invalid job state, transcript segments and malformed result snapshots", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(saveLocalJob(makeJob({ stage: "unknown" as LocalJob["stage"] }))).rejects.toThrow("Etapa do trabalho inválida.");
    await expect(saveLocalJob(makeJob({ status: "ready" }))).rejects.toThrow("Estado pronto exige etapa de revisão.");
    await expect(saveLocalJob(makeJob({ segments: [{ start: 5, end: 4, text: "inválido" }] }))).rejects.toThrow("Trecho de transcrição inválido.");
    await expect(saveLocalJob(makeJob({ clips: [{ id: "clip-1", title: "corte", hook: "", start: -1, end: 12, score: 1, reason: "", hashtags: [] }] }))).rejects.toThrow("Resultado de corte inválido.");
    await expect(saveLocalJob(makeJob({ stage: "reviewing", status: "ready", segments: [] }))).rejects.toThrow("O trabalho pronto precisa preservar transcrição e cortes.");
  });

  it("rejects unsafe checkpoint timestamps", () => {
    const base = makeJob();
    for (const timestamp of [1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, 0, -1]) {
      expect(() => validateLocalJob({ ...base, createdAt: timestamp, updatedAt: timestamp })).toThrow("Datas do trabalho inválidas.");
      expect(() => validateLocalJob({ ...base, updatedAt: timestamp })).toThrow("Datas do trabalho inválidas.");
    }
    expect(() => validateLocalJob({ ...base, createdAt: Number.MAX_SAFE_INTEGER, updatedAt: Number.MAX_SAFE_INTEGER })).not.toThrow();
  });

  it("accepts a complete ready snapshot and validates its selected clip", () => {
    const clip = { id: "clip-1", title: "Momento principal", hook: "Veja isso", start: 5, end: 25, score: 9, reason: "Destaque", hashtags: ["#corte", "#viral", "#shorts"] };
    const ready = makeJob({
      stage: "reviewing",
      status: "ready",
      segments: [{ start: 4, end: 26, text: "Trecho transcrito" }],
      clips: [clip],
      activeId: "clip-1",
    });
    expect(() => validateLocalJob(ready)).not.toThrow();
    expect(() => validateLocalJob({ ...ready, activeId: "missing" })).toThrow("Corte selecionado não pertence ao trabalho.");
    expect(() => validateLocalJob({ ...ready, clips: [clip, { ...clip }] })).toThrow("Identificadores de cortes duplicados no trabalho.");
    expect(() => validateLocalJob({ ...ready, activeId: "" })).toThrow("Corte ativo inválido.");
    expect(() => validateLocalJob({ ...ready, clips: [{ ...clip, hashtags: [1] as unknown as string[] }] })).toThrow("Resultado de corte inválido.");
    expect(() => validateLocalJob({ ...ready, updatedAt: ready.createdAt - 1 })).toThrow("Datas do trabalho inválidas.");
    const chunk = { index: 0, start: 0, end: 15, segment: { start: 0, end: 15, text: "bloco concluído" } };
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: [chunk] })).not.toThrow();
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: [chunk, chunk] })).toThrow("Bloco de transcrição concluído inválido.");
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: [{ ...chunk, index: 3600 }] })).toThrow("Bloco de transcrição concluído inválido.");
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: [{ ...chunk, segment: { start: 0, end: 20, text: "fora do bloco" } }] })).toThrow("Resultado do bloco de transcrição inválido.");
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: [{ ...chunk, segment: undefined as never }] })).toThrow("Resultado do bloco de transcrição inválido.");
    const oversizedChunks = Array.from({ length: 25 }, (_, index) => ({ index, start: 0, end: 60, segment: { start: 0, end: 60, text: "x".repeat(5000) } }));
    expect(() => validateLocalJob({ ...makeJob(), completedChunks: oversizedChunks })).toThrow("Transcrição extensa demais para salvar.");
  });

  it("rejects an empty saved transcript so it cannot be resumed as a completed transcription", () => {
    expect(() => validateLocalJob(makeJob({ stage: "finding", segments: [] }))).toThrow("Transcrição ausente para retomar o trabalho.");
  });

  it("rejects invalid duration, empty files and excessive transcript size", async () => {
    vi.stubGlobal("indexedDB", undefined);
    await expect(saveLocalJob(makeJob({ duration: Number.NaN }))).rejects.toThrow("Duração inválida");
    await expect(saveLocalJob(makeJob({ file: new Blob() }))).rejects.toThrow("Arquivo do trabalho inválido");
    await expect(saveLocalJob(makeJob({ segments: Array.from({ length: 401 }, () => ({ start: 0, end: 1, text: "x" })) }))).rejects.toThrow("Transcrição extensa");
  });

  it("rejects non-video files and malformed identifiers before persistence", () => {
    const job = makeJob();
    expect(() => validateLocalJob({ ...job, file: new Blob(["not a video"], { type: "text/plain" }) })).toThrow("Arquivo do trabalho inválido.");
    expect(() => validateLocalJob({ ...job, id: 42 as unknown as string })).toThrow("Identificação do trabalho inválida.");
    expect(() => validateLocalJob({ ...job, fileName: 42 as unknown as string })).toThrow("Identificação do trabalho inválida.");
    expect(() => validateLocalJob({ ...job, activeId: 42 as unknown as string })).toThrow("Corte ativo inválido.");
  });

  it("requires a non-empty, bounded ready snapshot and rejects oversized error messages", () => {
    const clip = { id: "clip-1", title: "Momento principal", hook: "Veja isso", start: 5, end: 25, score: 9, reason: "Destaque", hashtags: ["#corte", "#viral", "#shorts"] };
    const ready = makeJob({
      stage: "reviewing",
      status: "ready",
      segments: [{ start: 4, end: 26, text: "Trecho transcrito" }],
      clips: [clip],
      activeId: "clip-1",
    });
    expect(() => validateLocalJob({ ...ready, clips: [], activeId: null })).toThrow("O trabalho pronto precisa preservar transcrição e cortes.");
    expect(() => validateLocalJob({ ...ready, error: "x".repeat(1001) })).toThrow("Mensagem de erro do trabalho inválida.");
    expect(() => validateLocalJob({ ...ready, clips: [{ ...clip, hashtags: ["#corte"] }] })).toThrow("Resultado de corte inválido.");
    expect(() => validateLocalJob({ ...ready, clips: [{ ...clip, captions: [{ start: 6, end: 7, text: "Legenda corrigida" }] }] })).not.toThrow();
    expect(() => validateLocalJob({ ...ready, clips: [{ ...clip, captions: [{ start: -1, end: 7, text: "Inválida" }] }] })).toThrow("Resultado de corte inválido.");
  });
});

describe("local job read integrity", () => {
  it("keeps valid checkpoints and counts malformed rows without changing the source data", () => {
    const valid = makeJob({ id: "valid-job" });
    const invalid = makeJob({ id: "invalid-job", status: "ready", stage: "transcribing" });
    const rows: unknown[] = [invalid, valid, null, { id: "incomplete" }];
    const original = [...rows];

    const result = inspectLocalJobs(rows);

    expect(result.jobs.map((job) => job.id)).toEqual(["valid-job"]);
    expect(result.invalidCount).toBe(3);
    expect(rows).toEqual(original);
    expect(rows[0]).toBe(invalid);
  });

  it("does not expose a malformed ready checkpoint as resumable", () => {
    const invalidReady = makeJob({ status: "ready", stage: "reviewing", segments: [], clips: [] });
    expect(inspectLocalJobs([invalidReady])).toEqual({ jobs: [], invalidCount: 1 });
  });
});


describe("local job deletion safety", () => {
  it("prevents deleting the active checkpoint while processing and allows inactive or finished jobs", () => {
    expect(canDeleteLocalJob("job-1", "job-1", true)).toBe(false);
    expect(canDeleteLocalJob("job-2", "job-1", true)).toBe(true);
    expect(canDeleteLocalJob("job-1", "job-1", false)).toBe(true);
    expect(canDeleteLocalJob("job-1", null, true)).toBe(true);
  });
});

describe("IndexedDB quota error recognition", () => {
  it("recognizes quota errors independent of DOMException realm identity", () => {
    expect(isStorageQuotaError({ name: "QuotaExceededError" })).toBe(true);
    expect(isStorageQuotaError({ name: "NS_ERROR_DOM_QUOTA_REACHED" })).toBe(true);
    expect(isStorageQuotaError(new Error("unrelated"))).toBe(false);
  });
});

describe("cross-tab local job locks", () => {
  it("runs the operation only after obtaining an exclusive lock for that job", async () => {
    const request = vi.fn(async (_name: string, options: { mode: string; ifAvailable: boolean }, callback: (lock: { name: string } | null) => Promise<string>) => {
      expect(options).toEqual({ mode: "exclusive", ifAvailable: true });
      return callback({ name: "held-lock" });
    });
    vi.stubGlobal("navigator", { locks: { request } });
    const task = vi.fn(async () => "completed");

    await expect(withLocalJobLock("job-1", task)).resolves.toBe("completed");
    expect(request).toHaveBeenCalledWith("corta-ai-studio:local-job:job-1", expect.any(Object), expect.any(Function));
    expect(task).toHaveBeenCalledOnce();
  });

  it("refuses the operation when another tab owns the lock", async () => {
    vi.stubGlobal("navigator", {
      locks: {
        request: async (_name: string, _options: unknown, callback: (lock: null) => Promise<unknown>) => callback(null),
      },
    });
    const task = vi.fn(async () => "must not run");

    await expect(withLocalJobLock("job-1", task)).rejects.toThrow("Esta análise está em uso em outra aba.");
    expect(task).not.toHaveBeenCalled();
  });

  it("fails closed when Web Locks are unavailable", async () => {
    vi.stubGlobal("navigator", {});
    const task = vi.fn(async () => "must not run");

    await expect(withLocalJobLock("job-1", task)).rejects.toThrow("não oferece proteção entre abas");
    expect(task).not.toHaveBeenCalled();
  });

  it("rejects invalid job identifiers before requesting a lock", async () => {
    const request = vi.fn();
    vi.stubGlobal("navigator", { locks: { request } });
    await expect(withLocalJobLock(" ", async () => undefined)).rejects.toThrow("Identificação do trabalho inválida.");
    expect(request).not.toHaveBeenCalled();
  });
});

describe("local job resume safety", () => {
  it("prevents starting a duplicate worker for the active job in this tab", () => {
    expect(canResumeLocalJob("job-1", "job-1", true)).toBe(false);
    expect(canResumeLocalJob("job-2", "job-1", true)).toBe(true);
    expect(canResumeLocalJob("job-1", "job-1", false)).toBe(true);
    expect(canResumeLocalJob("job-1", null, true)).toBe(true);
  });

  it("requires saved transcript data before finding or reviewing cuts", () => {
    const base = makeJob({ stage: "finding", status: "interrupted" });
    expect(() => validateLocalJob(base)).toThrow("Esta etapa exige uma transcrição salva para retomada.");
    expect(() => validateLocalJob({ ...base, segments: [{ start: 1, end: 2, text: "fala" }] })).not.toThrow();
    expect(() => validateLocalJob({ ...base, stage: "reviewing", segments: [{ start: 1, end: 2, text: "fala" }], clips: [] })).toThrow("O trabalho pronto precisa preservar transcrição e cortes.");
  });
});
