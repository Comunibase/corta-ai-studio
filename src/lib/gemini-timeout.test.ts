import { describe, expect, it, vi } from "vitest";
import {
  GeminiTimeoutError,
  isAbortError,
  isGeminiTimeoutError,
  withGeminiTimeout,
} from "./gemini-timeout";

describe("withGeminiTimeout (Passo 48)", () => {
  it("resolve normalmente antes do timeout", async () => {
    await expect(
      withGeminiTimeout("a seleção de cortes", 1_000, async () => "ok"),
    ).resolves.toBe("ok");
  });

  it("estoura o timeout mesmo se a chamada nunca resolver e aborta o sinal", async () => {
    let seenSignal: AbortSignal | undefined;
    const never = vi.fn((signal: AbortSignal) => {
      seenSignal = signal;
      return new Promise<string>(() => {});
    });
    const error = await withGeminiTimeout("a seleção de cortes", 10, never).catch(
      (caught: unknown) => caught,
    );
    expect(isGeminiTimeoutError(error)).toBe(true);
    expect(error).toBeInstanceOf(GeminiTimeoutError);
    expect((error as GeminiTimeoutError).message).toContain("demorou mais que o normal");
    expect((error as GeminiTimeoutError).details).toContain("timeout");
    expect(seenSignal?.aborted).toBe(true);
  });

  it("cancelamento externo rejeita como AbortError e aborta o sinal da tentativa", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const pending = withGeminiTimeout(
      "a seleção de cortes",
      60_000,
      (signal) => {
        seenSignal = signal;
        return new Promise<string>(() => {});
      },
      controller.signal,
    );
    controller.abort();
    const error = await pending.catch((caught: unknown) => caught);
    expect(isAbortError(error)).toBe(true);
    expect(isGeminiTimeoutError(error)).toBe(false);
    expect(seenSignal?.aborted).toBe(true);
  });

  it("sinal externo já abortado nem inicia a chamada", async () => {
    const controller = new AbortController();
    controller.abort();
    const run = vi.fn(async () => "ok");
    await expect(
      withGeminiTimeout("a seleção de cortes", 1_000, run, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(run).not.toHaveBeenCalled();
  });

  it("erro da chamada antes do timeout passa sem virar timeout", async () => {
    await expect(
      withGeminiTimeout("o gancho", 1_000, async () => {
        throw new Error("HTTP 500");
      }),
    ).rejects.toThrow("HTTP 500");
  });
});
