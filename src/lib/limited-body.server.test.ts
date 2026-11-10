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

  it("rejects a body that exceeds the limit", async () => {
    await expect(readLimitedBody(streamOf("abc", "def"), 5)).rejects.toThrow(RangeError);
  });

  it("accepts an empty request body", async () => {
    const body = await readLimitedBody(null, 0);
    expect(body.size).toBe(0);
  });

  it("rejects invalid limits", async () => {
    await expect(readLimitedBody(streamOf("a"), Number.POSITIVE_INFINITY)).rejects.toThrow(RangeError);
  });
});
