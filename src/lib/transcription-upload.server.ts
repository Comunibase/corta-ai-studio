/**
 * Accept only the exact PCM WAV payload produced by the browser encoder.
 * MIME types are user-controlled metadata, so validate the RIFF/WAVE header
 * and PCM layout before forwarding bytes to the AI gateway.
 */
export async function getValidTranscriptionFile(form: FormData, maxBytes: number): Promise<File | null> {
  const entries = Array.from(form.entries());
  if (entries.length !== 1 || entries[0]?.[0] !== "file") return null;

  const value = entries[0][1];
  if (!(value instanceof File)) return null;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || value.size < 46 || value.size > maxBytes) return null;
  if (value.type.toLowerCase() !== "audio/wav") return null;

  const bytes = new DataView(await value.slice(0, 44).arrayBuffer());
  const readTag = (offset: number) =>
    String.fromCharCode(bytes.getUint8(offset), bytes.getUint8(offset + 1), bytes.getUint8(offset + 2), bytes.getUint8(offset + 3));

  // Match the canonical 44-byte PCM header emitted by encodeWav().
  if (
    readTag(0) !== "RIFF" ||
    bytes.getUint32(4, true) !== value.size - 8 ||
    readTag(8) !== "WAVE" ||
    readTag(12) !== "fmt " ||
    bytes.getUint32(16, true) !== 16 ||
    bytes.getUint16(20, true) !== 1 ||
    bytes.getUint16(22, true) !== 1 ||
    bytes.getUint32(24, true) !== 16_000 ||
    bytes.getUint32(28, true) !== 32_000 ||
    bytes.getUint16(32, true) !== 2 ||
    bytes.getUint16(34, true) !== 16 ||
    readTag(36) !== "data" ||
    bytes.getUint32(40, true) !== value.size - 44 ||
    (value.size - 44) % 2 !== 0
  ) {
    return null;
  }

  return value;
}
