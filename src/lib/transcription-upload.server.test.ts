import { describe, expect, it } from "vitest";

import { getValidTranscriptionFile } from "./transcription-upload.server";

describe("transcription upload validation", () => {
  it("accepts one non-empty WAV file in the expected field", () => {
    const form = new FormData();
    const file = new File(["wav-data"], "chunk.wav", { type: "audio/wav" });
    form.append("file", file);

    expect(getValidTranscriptionFile(form, 1024)).toBe(file);
  });

  it("rejects duplicate files and unexpected multipart fields", () => {
    const duplicate = new FormData();
    duplicate.append("file", new File(["one"], "one.wav", { type: "audio/wav" }));
    duplicate.append("file", new File(["two"], "two.wav", { type: "audio/wav" }));
    const extra = new FormData();
    extra.append("file", new File(["one"], "one.wav", { type: "audio/wav" }));
    extra.append("prompt", "unexpected");

    expect(getValidTranscriptionFile(duplicate, 1024)).toBeNull();
    expect(getValidTranscriptionFile(extra, 1024)).toBeNull();
  });

  it("rejects empty, oversized, non-WAV and non-file values", () => {
    const empty = new FormData();
    empty.append("file", new File([], "empty.wav", { type: "audio/wav" }));
    const oversized = new FormData();
    oversized.append("file", new File(["x".repeat(20)], "large.wav", { type: "audio/wav" }));
    const wrongType = new FormData();
    wrongType.append("file", new File(["audio"], "audio.mp3", { type: "audio/mpeg" }));
    const text = new FormData();
    text.append("file", "not a file");

    expect(getValidTranscriptionFile(empty, 1024)).toBeNull();
    expect(getValidTranscriptionFile(oversized, 10)).toBeNull();
    expect(getValidTranscriptionFile(wrongType, 1024)).toBeNull();
    expect(getValidTranscriptionFile(text, 1024)).toBeNull();
  });
});
