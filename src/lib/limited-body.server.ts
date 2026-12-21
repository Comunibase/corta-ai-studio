/**
 * Read a request body into a bounded byte array.
 *
 * Content-Length is optional and may be inaccurate, so enforce the limit while
 * consuming the stream instead of relying only on request headers.
 */
export async function readLimitedBody(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("O limite do corpo da requisição é inválido.");
  }
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  if (!stream) return new Uint8Array();

  const reader = stream.getReader();
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    void reader.cancel(new DOMException("Aborted", "AbortError")).catch(() => undefined);
  };
  signal?.addEventListener("abort", onAbort, { once: true });
  if (signal?.aborted) onAbort();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      if (aborted || signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const { done, value } = await reader.read();
      if (aborted || signal?.aborted) throw new DOMException("Aborted", "AbortError");
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RangeError("O corpo da requisição excedeu o limite permitido.");
      }
      chunks.push(value.slice());
    }
  } finally {
    signal?.removeEventListener("abort", onAbort);
    reader.releaseLock();
  }

  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
