import { ALL_FORMATS, BlobSource, BufferTarget, Conversion, Input, Mp4OutputFormat, Output } from "mediabunny";

/**
 * Convert a browser-recorded WebM render into a real MP4 container.
 * The editor's canvas compositor remains provider-independent; Mediabunny
 * performs the final container/codec conversion locally in the browser.
 */
export async function ensureMp4Export(
  blob: Blob,
  options: { signal?: AbortSignal; onProgress?: (progress: number) => void } = {},
): Promise<Blob> {
  if (!(blob instanceof Blob) || blob.size <= 0) {
    throw new TypeError("A renderização não produziu um arquivo válido.");
  }
  if (blob.type.split(";")[0]?.trim().toLowerCase() === "video/mp4") return blob;
  if (blob.type.split(";")[0]?.trim().toLowerCase() !== "video/webm") {
    throw new Error("O formato temporário da renderização não pode ser convertido para MP4.");
  }
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const input = new Input({
    formats: ALL_FORMATS,
    source: new BlobSource(blob),
  });
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target,
  });
  const conversion = await Conversion.init({ input, output });
  if (!conversion.isValid) {
    throw new Error("Este navegador não conseguiu preparar a conversão para MP4. Tente no Chrome ou Edge atualizado.");
  }
  conversion.onProgress = (progress) => options.onProgress?.(Math.max(0, Math.min(1, progress)));
  await conversion.execute();
  if (options.signal?.aborted) throw new DOMException("Aborted", "AbortError");

  const buffer = target.buffer;
  if (!buffer || buffer.byteLength === 0) {
    throw new Error("A conversão terminou sem gerar um MP4 válido.");
  }
  const mp4 = new Blob([buffer], { type: "video/mp4" });
  if (mp4.size < 1024) {
    throw new Error("O arquivo MP4 gerado está incompleto.");
  }
  return mp4;
}
