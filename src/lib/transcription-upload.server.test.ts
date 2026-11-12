import { describe, expect, it } from "vitest";

import { getValidTranscriptionFile } from "./transcription-upload.server";

function createPcmWav(): Uint8Array {
  const bytes = new Uint8Array(46);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, value: string) => {
    for (let index = 0; index < value.length; index++) view.setUint8(offset + index, value.charCodeAt(index));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes.length - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16_000, true);
  view.setUint32(28, 32_000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, 2, true);
  return bytes;
}

function makeFile(data: BlobPart[], name: string, type: string): File {
  const file = new File(data, name, { type });
  const content = data[0];
  const bytes = content instanceof Uint8Array
    ? content.slice().buffer
    : new TextEncoder().encode(String(content ?? "")).buffer;
  // jsdom's File shim omits Blob.arrayBuffer(); provide the standard method
  // used by the server implementation while keeping the test bytes explicit.
  Object.defineProperty(file, "arrayBuffer", { value: async () => bytes.slice(0) });
  Object.defineProperty(file, "__testBytes", { value: bytes });
  return file;
}

function fileForm(file: File): FormData {
  const form = new FormData();
  form.append("file", file);
  const appended = form.get("file");
  const bytes = (file as File & { __testBytes?: ArrayBuffer }).__testBytes;
  if (appended instanceof File && bytes) {
    Object.defineProperty(appended, "arrayBuffer", { value: async () => bytes.slice(0) });
  }
  return form;
}

describe("transcription upload validation", () => {
  it("accepts one non-empty canonical 16 kHz mono PCM WAV file", async () => {
    const file = makeFile([createPcmWav()], "chunk.wav", "audio/wav");
    await expect(getValidTranscriptionFile(fileForm(file), 1024)).resolves.toBe(file);
  });

  it("rejects duplicate files and unexpected multipart fields", async () => {
    const duplicate = new FormData();
    duplicate.append("file", makeFile([createPcmWav()], "one.wav", "audio/wav"));
    duplicate.append("file", makeFile([createPcmWav()], "two.wav", "audio/wav"));
    const extra = fileForm(makeFile([createPcmWav()], "one.wav", "audio/wav"));
    extra.append("prompt", "unexpected");

    await expect(getValidTranscriptionFile(duplicate, 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(extra, 1024)).resolves.toBeNull();
  });

  it("rejects empty, oversized, non-WAV and non-file values", async () => {
    const empty = fileForm(new File([], "empty.wav", { type: "audio/wav" }));
    const oversized = fileForm(new File([createPcmWav()], "large.wav", { type: "audio/wav" }));
    const wrongType = fileForm(new File([createPcmWav()], "audio.mp3", { type: "audio/mpeg" }));
    const text = new FormData();
    text.append("file", "not a file");

    await expect(getValidTranscriptionFile(empty, 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(oversized, 10)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(wrongType, 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(text, 1024)).resolves.toBeNull();
  });

  it("rejects spoofed MIME types and malformed or incompatible WAV headers", async () => {
    const spoofed = fileForm(makeFile(["wav-data"], "fake.wav", "audio/wav"));
    const invalidRate = createPcmWav();
    new DataView(invalidRate.buffer).setUint32(24, 44_100, true);
    const invalidChannels = createPcmWav();
    new DataView(invalidChannels.buffer).setUint16(22, 2, true);
    const invalidLength = createPcmWav();
    new DataView(invalidLength.buffer).setUint32(4, 999, true);

    await expect(getValidTranscriptionFile(spoofed, 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(fileForm(makeFile([invalidRate], "rate.wav", "audio/wav")), 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(fileForm(makeFile([invalidChannels], "stereo.wav", "audio/wav")), 1024)).resolves.toBeNull();
    await expect(getValidTranscriptionFile(fileForm(makeFile([invalidLength], "length.wav", "audio/wav")), 1024)).resolves.toBeNull();
  });
});
