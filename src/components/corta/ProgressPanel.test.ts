import { describe, expect, it } from "vitest";
import { porcentagemAnalise } from "./ProgressPanel";
describe("porcentagemAnalise (Passo 64)", () => {
  it("nao finge porcentagem na decodificacao", () => {
    expect(porcentagemAnalise("decoding", 0, 0)).toBe(0);
  });
  it("avanca pelos blocos transcritos", () => {
    expect(porcentagemAnalise("transcribing", 0, 10)).toBe(33);
    expect(porcentagemAnalise("transcribing", 5, 10)).toBe(50);
    expect(porcentagemAnalise("transcribing", 10, 10)).toBe(67);
  });
  it("procurando cortes fica em 67% (2 de 3 etapas)", () => {
    expect(porcentagemAnalise("finding", 0, 0)).toBe(67);
  });
});
