/**
 * Read a request body into a bounded Blob.
 *
 * Content-Length is optional and may be inaccurate, so enforce the limit while
 * consuming the stream instead of relying only on request headers.
 */
export async function readLimitedBody(
  stream: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<Blob> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("O limite do corpo da requisição é inválido.");
  }
  if (!stream) return new Blob();

  const reader = stream.getReader();
  const chunks: BlobPart[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RangeError("O corpo da requisição excedeu o limite permitido.");
      }
      // Copy each chunk to an owned ArrayBuffer accepted by BlobPart typings.
      chunks.push(value.slice().buffer as ArrayBuffer);
    }
  } finally {
    reader.releaseLock();
  }
  return new Blob(chunks);
}
