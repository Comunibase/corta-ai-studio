import { describe, expect, it } from "vitest";

import { readLimitedBody } from "./limited-body.server";

function streamOf(...parts: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

describe("readLimitedBody", () => {
  it("reads a request body within the configured limit", async () => {
    const body = await readLimitedBody(streamOf("abc", "def"), 6);
    expect(body.size).toBe(6);
    const text = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(body);
    });
    expect(text).toBe("abcdef");
  });

  it("preserves JSON from a native Request body stream", async () => {
    const original = JSON.stringify({ duration: 60, segments: [{ start: 0, end: 15, text: "fala válida" }] });
    const req = new Request("https://studio.example/api/find-clips", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: original,
    });

    await expect(req.clone().text()).resolves.toBe(original);
    const body = await readLimitedBody(req.body, 6 * 1024 * 1024);
    const bodyText = await body.text();
    expect(bodyText).toBe(original);
    expect(JSON.parse(bodyText)).toEqual(JSON.parse(original));
  });

  it("preserves JSON from an explicitly encoded byte Request body with the route timeout signal", async () => {
    const original = JSON.stringify({ url: "https://youtu.be/abcdefghijk", duration: 60 });
    const req = new Request("https://studio.example/api/youtube-analysis", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: new TextEncoder().encode(original),
    });
    const signal = AbortSignal.any([req.signal, AbortSignal.timeout(10_000)]);

    await expect(req.clone().text()).resolves.toBe(original);
    const body = await readLimitedBody(req.body, 8_192, signal);
    expect(await body.text()).toBe(original);
  });

  it("rejects a body that exceeds the limit", async () => {
    await expect(readLimitedBody(streamOf("abc", "def"), 5)).rejects.toThrow(RangeError);
  });

  it("cancels a pending body read when the request is aborted", async () => {
    const controller = new AbortController();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({
      cancel() {
        cancelled = true;
      },
    });
    const pending = readLimitedBody(stream, 1024, controller.signal);
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(cancelled).toBe(true);
  });

  it("rejects a request that was already aborted before body reading", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(readLimitedBody(streamOf("abc"), 10, controller.signal))
      .rejects.toMatchObject({ name: "AbortError" });
  });

  it("accepts an empty request body", async () => {
    const body = await readLimitedBody(null, 0);
    expect(body.size).toBe(0);
  });

  it("rejects invalid limits", async () => {
    await expect(readLimitedBody(streamOf("a"), Number.POSITIVE_INFINITY)).rejects.toThrow(RangeError);
  });
});
