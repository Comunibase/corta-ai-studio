/**
 * Sequential batch orchestration. It deliberately renders one clip at a time
 * to avoid exhausting browser decoder, canvas and memory resources.
 */
export type BatchRenderItem<TOutput> = {
  id: string;
  render: (input: { signal: AbortSignal; onProgress: (progress: number) => void }) => Promise<TOutput>;
  persist: (output: TOutput) => Promise<void>;
};

export type BatchRenderItemResult<TOutput> = {
  id: string;
  status: "completed" | "failed" | "cancelled";
  output: TOutput | null;
  error: string | null;
};

export type BatchRenderProgress = {
  currentId: string | null;
  currentIndex: number;
  total: number;
  completed: number;
  failed: number;
  cancelled: number;
  currentProgress: number;
  overallProgress: number;
};

export async function renderClipsSequentially<TOutput>(
  items: BatchRenderItem<TOutput>[],
  options: {
    signal?: AbortSignal;
    onProgress?: (progress: BatchRenderProgress) => void;
    onItemResult?: (result: BatchRenderItemResult<TOutput>) => void;
  } = {},
): Promise<BatchRenderItemResult<TOutput>[]> {
  if (!Array.isArray(items) || items.length === 0) throw new TypeError("Selecione pelo menos um corte para exportar.");
  const ids = new Set<string>();
  for (const item of items) {
    if (!item || typeof item.id !== "string" || !item.id.trim() || ids.has(item.id)) {
      throw new TypeError("A lista de exportação contém identificadores inválidos ou duplicados.");
    }
    if (typeof item.render !== "function" || typeof item.persist !== "function") {
      throw new TypeError("Cada corte precisa ter uma etapa de renderização e armazenamento.");
    }
    ids.add(item.id);
  }

  const results: BatchRenderItemResult<TOutput>[] = [];
  let completed = 0;
  let failed = 0;
  let cancelled = 0;
  const report = (currentId: string | null, currentIndex: number, currentProgress: number) => {
    options.onProgress?.({
      currentId,
      currentIndex,
      total: items.length,
      completed,
      failed,
      cancelled,
      currentProgress,
      overallProgress: Math.min(100, ((completed + failed + cancelled + currentProgress / 100) / items.length) * 100),
    });
  };

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index]!;
    if (options.signal?.aborted) {
      const result = { id: item.id, status: "cancelled" as const, output: null, error: null };
      results.push(result);
      cancelled += 1;
      options.onItemResult?.(result);
      report(null, index + 1, 0);
      continue;
    }

    let currentProgress = 0;
    report(item.id, index + 1, currentProgress);
    try {
      const output = await item.render({
        signal: options.signal ?? new AbortController().signal,
        onProgress: (value) => {
          if (!Number.isFinite(value)) return;
          currentProgress = Math.max(currentProgress, Math.min(100, Math.max(0, value)));
          report(item.id, index + 1, currentProgress);
        },
      });
      if (options.signal?.aborted) throw new DOMException("Exportação cancelada.", "AbortError");
      await item.persist(output);
      completed += 1;
      const result = { id: item.id, status: "completed" as const, output, error: null };
      results.push(result);
      options.onItemResult?.(result);
      report(item.id, index + 1, 100);
    } catch (error) {
      if (options.signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
        cancelled += 1;
        const result = { id: item.id, status: "cancelled" as const, output: null, error: null };
        results.push(result);
        options.onItemResult?.(result);
        report(null, index + 1, 0);
        // An abort cancels the current item and all remaining work.
        for (let rest = index + 1; rest < items.length; rest += 1) {
          cancelled += 1;
          const skipped = { id: items[rest]!.id, status: "cancelled" as const, output: null, error: null };
          results.push(skipped);
          options.onItemResult?.(skipped);
        }
        break;
      }
      failed += 1;
      const message = error instanceof Error ? error.message : "Falha desconhecida na exportação.";
      const result = { id: item.id, status: "failed" as const, output: null, error: message.slice(0, 500) };
      results.push(result);
      options.onItemResult?.(result);
      report(item.id, index + 1, 100);
    }
  }

  report(null, items.length, 0);
  return results;
}
