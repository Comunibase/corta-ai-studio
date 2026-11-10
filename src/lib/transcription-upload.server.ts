/**
 * Accept only the exact payload produced by the client audio encoder.
 * This prevents ignored multipart fields, duplicate files and unexpected media
 * types from reaching the AI gateway.
 */
export function getValidTranscriptionFile(form: FormData, maxBytes: number): File | null {
  const entries = Array.from(form.entries());
  if (entries.length !== 1 || entries[0]?.[0] !== "file") return null;

  const value = entries[0][1];
  if (!(value instanceof File)) return null;
  if (!Number.isSafeInteger(maxBytes) || maxBytes <= 0 || value.size <= 0 || value.size > maxBytes) return null;
  if (value.type.toLowerCase() !== "audio/wav") return null;

  return value;
}
