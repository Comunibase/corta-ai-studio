import { describe, expect, it } from "vitest";
import {
  playErrorMessage,
  previewSeekTarget,
  shouldRetryPlay,
  shouldTogglePreviewOnClick,
} from "./preview-playback";

describe("shouldTogglePreviewOnClick", () => {
  it("alterna no toque entregue ao contêiner pela captura do ponteiro", () => {
    expect(
      shouldTogglePreviewOnClick({ suppressClick: false, targetButtonLabel: null, targetIsFormControl: false }),
    ).toBe(true);
  });

  it("alterna no overlay Reproduzir", () => {
    expect(
      shouldTogglePreviewOnClick({ suppressClick: false, targetButtonLabel: "Reproduzir", targetIsFormControl: false }),
    ).toBe(true);
  });

  it("ignora clique suprimido após arrasto de ajuste", () => {
    expect(
      shouldTogglePreviewOnClick({ suppressClick: true, targetButtonLabel: null, targetIsFormControl: false }),
    ).toBe(false);
  });

  it("ignora botões internos com ação própria", () => {
    expect(
      shouldTogglePreviewOnClick({
        suppressClick: false,
        targetButtonLabel: "Abrir prévia em tela cheia",
        targetIsFormControl: false,
      }),
    ).toBe(false);
  });

  it("ignora controles de formulário", () => {
    expect(
      shouldTogglePreviewOnClick({ suppressClick: false, targetButtonLabel: null, targetIsFormControl: true }),
    ).toBe(false);
  });
});

describe("previewSeekTarget", () => {
  it("volta ao início quando a posição está antes do corte", () => {
    expect(previewSeekTarget(0, 12, 42)).toBe(12);
  });

  it("volta ao início quando a posição passou do fim do corte", () => {
    expect(previewSeekTarget(42, 12, 42)).toBe(12);
    expect(previewSeekTarget(90, 12, 42)).toBe(12);
  });

  it("mantém a posição dentro do corte", () => {
    expect(previewSeekTarget(20, 12, 42)).toBeNull();
  });

  it("volta ao início com posição inválida", () => {
    expect(previewSeekTarget(Number.NaN, 12, 42)).toBe(12);
  });
});

describe("playErrorMessage", () => {
  it("explica bloqueio do navegador em português", () => {
    expect(playErrorMessage("NotAllowedError")).toContain("bloqueou a reprodução");
  });

  it("explica formato não suportado em português", () => {
    expect(playErrorMessage("NotSupportedError")).toContain("não pôde ser reproduzido");
  });

  it("usa mensagem genérica em português para erro desconhecido", () => {
    expect(playErrorMessage(undefined)).toContain("Não foi possível reproduzir");
    expect(playErrorMessage("QualquerOutro")).toContain("Não foi possível reproduzir");
  });
});

describe("shouldRetryPlay", () => {
  it("tenta de novo uma vez após AbortError", () => {
    expect(shouldRetryPlay("AbortError", false)).toBe(true);
    expect(shouldRetryPlay("AbortError", true)).toBe(false);
  });

  it("não repete outros erros", () => {
    expect(shouldRetryPlay("NotAllowedError", false)).toBe(false);
    expect(shouldRetryPlay(undefined, false)).toBe(false);
  });
});
