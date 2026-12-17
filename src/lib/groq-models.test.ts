import { describe, expect, it } from "vitest";
import {
  GROQ_WHISPER_MODELS,
  announceGroqModel,
  describeGroqModelEvent,
  groqModelOrder,
  groqRotationReason,
} from "./groq-models";

describe("Passo 65 - escada de modelos gratuitos Groq", () => {
  it("tem so os Whisper de producao da doc oficial, turbo primeiro", () => {
    expect(GROQ_WHISPER_MODELS).toEqual(["whisper-large-v3-turbo", "whisper-large-v3"]);
  });

  it("comeca pelo modelo que funcionou por ultimo", () => {
    expect(groqModelOrder("whisper-large-v3-turbo")).toEqual([
      "whisper-large-v3-turbo",
      "whisper-large-v3",
    ]);
    expect(groqModelOrder("whisper-large-v3")).toEqual([
      "whisper-large-v3",
      "whisper-large-v3-turbo",
    ]);
  });

  it("troca em 429, timeout, 5xx, rede e modelo indisponivel", () => {
    expect(groqRotationReason({ status: 429 })).toBe("limite");
    expect(groqRotationReason({ status: 504 })).toBe("timeout");
    expect(groqRotationReason({ status: null, providerCode: "timeout" })).toBe("timeout");
    expect(groqRotationReason({ status: 503 })).toBe("temporario");
    expect(groqRotationReason({ status: null })).toBe("temporario");
    expect(groqRotationReason({ status: 404 })).toBe("indisponivel");
    expect(
      groqRotationReason({
        status: 400,
        providerCode: "model_not_found",
        providerMessage: "The model does not exist",
      }),
    ).toBe("indisponivel");
  });

  it("nao troca em erro de chave nem de audio", () => {
    expect(groqRotationReason({ status: 401 })).toBeNull();
    expect(groqRotationReason({ status: 403 })).toBeNull();
    expect(
      groqRotationReason({
        status: 400,
        providerMessage: "Invalid audio file",
      }),
    ).toBeNull();
  });

  it("mostra modelo em uso e a troca, com a mesma chave", () => {
    expect(describeGroqModelEvent({ model: "whisper-large-v3-turbo" })).toContain(
      "whisper-large-v3-turbo",
    );
    const troca = describeGroqModelEvent({
      model: "whisper-large-v3",
      previousModel: "whisper-large-v3-turbo",
      reason: "limite",
    });
    expect(troca).toContain("whisper-large-v3-turbo");
    expect(troca).toContain("whisper-large-v3");
    expect(troca).toContain("mesma chave");
    expect(() => announceGroqModel({ model: "whisper-large-v3" })).not.toThrow();
  });
});
