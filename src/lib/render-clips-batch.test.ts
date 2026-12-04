import { describe, expect, it, vi } from "vitest";
import { renderClipsSequentially } from "./render-clips-batch";

describe("sequential clip batch orchestration", () => {
  it("renders and persists clips sequentially and reports aggregate progress", async () => {
    const order: string[] = [];
    const progress = vi.fn();
    const result = await renderClipsSequentially([
      { id: "a", render: async ({ onProgress }) => { order.push("render-a"); onProgress(50); return "A"; }, persist: async () => { order.push("save-a"); } },
      { id: "b", render: async () => { order.push("render-b"); return "B"; }, persist: async () => { order.push("save-b"); } },
    ], { onProgress: progress });
    expect(order).toEqual(["render-a", "save-a", "render-b", "save-b"]);
    expect(result.map((item) => item.status)).toEqual(["completed", "completed"]);
    expect(progress).toHaveBeenCalled();
    expect(progress.mock.calls.at(-1)?.[0]).toMatchObject({ completed: 2, failed: 0, cancelled: 0, overallProgress: 100 });
  });

  it("continues after an individual clip fails but marks only that clip failed", async () => {
    const persist = vi.fn();
    const result = await renderClipsSequentially([
      { id: "a", render: async () => { throw new Error("codec failed"); }, persist },
      { id: "b", render: async () => "B", persist },
    ]);
    expect(result.map((item) => item.status)).toEqual(["failed", "completed"]);
    expect(result[0]?.error).toBe("codec failed");
    expect(persist).toHaveBeenCalledOnce();
  });

  it("stops remaining work after cancellation and records skipped items", async () => {
    const controller = new AbortController();
    const result = await renderClipsSequentially([
      { id: "a", render: async () => { controller.abort(); throw new DOMException("cancelled", "AbortError"); }, persist: async () => undefined },
      { id: "b", render: vi.fn(async () => "B"), persist: async () => undefined },
    ], { signal: controller.signal });
    expect(result.map((item) => item.status)).toEqual(["cancelled", "cancelled"]);
    expect(result.map((item) => item.id)).toEqual(["a", "b"]);
  });

  it("does not persist output if the batch was cancelled after rendering", async () => {
    const controller = new AbortController();
    const persist = vi.fn();
    const result = await renderClipsSequentially([
      { id: "a", render: async () => { controller.abort(); return "A"; }, persist },
    ], { signal: controller.signal });
    expect(result[0]?.status).toBe("cancelled");
    expect(persist).not.toHaveBeenCalled();
  });

  it("rejects empty batches, duplicate identifiers and incomplete item handlers", async () => {
    await expect(renderClipsSequentially([])).rejects.toThrow(/pelo menos um corte/i);
    await expect(renderClipsSequentially([
      { id: "a", render: async () => "A", persist: async () => undefined },
      { id: "a", render: async () => "B", persist: async () => undefined },
    ])).rejects.toThrow(/duplicados/i);
    await expect(renderClipsSequentially([{ id: "a", render: async () => "A" } as never])).rejects.toThrow(/renderização e armazenamento/i);
  });

  it("marks all items cancelled when the signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const render = vi.fn(async () => "never");
    const result = await renderClipsSequentially([
      { id: "a", render, persist: async () => undefined },
      { id: "b", render, persist: async () => undefined },
    ], { signal: controller.signal });
    expect(result.map((item) => item.status)).toEqual(["cancelled", "cancelled"]);
    expect(render).not.toHaveBeenCalled();
  });
});
