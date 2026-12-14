import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectarMotorLocal,
  lerTokenMotorLocal,
  salvarTokenMotorLocal,
} from "./motor-local";

function respostaJson(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("detectarMotorLocal", () => {
  it("retorna nao-encontrado quando o motor nao responde", async () => {
    const fetchFn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const estado = await detectarMotorLocal({ token: "abc", fetchFn });
    expect(estado.status).toBe("nao-encontrado");
    expect(fetchFn).toHaveBeenCalledWith(
      "http://127.0.0.1:5189/saude",
      expect.objectContaining({
        headers: { "X-Corta-Token": "abc" },
      }),
    );
  });

  it("retorna sem-pareamento quando encontra o motor sem codigo salvo", async () => {
    const fetchFn = vi.fn(async () =>
      respostaJson({ ok: true, versao: "1.0.0", ffmpeg: true, whisper: true }),
    );
    const estado = await detectarMotorLocal({ token: "", fetchFn });
    expect(estado.status).toBe("sem-pareamento");
    if (estado.status !== "nao-encontrado") {
      expect(estado.versao).toBe("1.0.0");
      expect(estado.ffmpeg.disponivel).toBe(true);
      expect(estado.whisper.disponivel).toBe(true);
    }
  });

  it("retorna sem-pareamento quando o motor recusa o codigo (401)", async () => {
    const fetchFn = vi.fn(async () => respostaJson({ erro: "token" }, 401));
    const estado = await detectarMotorLocal({ token: "errado", fetchFn });
    expect(estado.status).toBe("sem-pareamento");
    expect(estado.mensagem).toContain("não foi aceito");
  });

  it("retorna conectado com versao, ffmpeg e whisper", async () => {
    const fetchFn = vi.fn(async () =>
      respostaJson({
        ok: true,
        versao: "1.2.3",
        ffmpeg: "7.1",
        whisper: "small",
      }),
    );
    const estado = await detectarMotorLocal({ token: "abc", fetchFn });
    expect(estado.status).toBe("conectado");
    if (estado.status === "conectado") {
      expect(estado.versao).toBe("1.2.3");
      expect(estado.ffmpeg).toEqual({ disponivel: true, detalhe: "7.1" });
      expect(estado.whisper).toEqual({ disponivel: true, detalhe: "small" });
    }
  });

  it("usa o codigo salvo no navegador quando nenhum e passado", async () => {
    salvarTokenMotorLocal("  salvo-123  ");
    expect(lerTokenMotorLocal()).toBe("salvo-123");
    const fetchFn = vi.fn(async () =>
      respostaJson({ ok: true, versao: "1", ffmpeg: false, whisper: false }),
    );
    const estado = await detectarMotorLocal({ fetchFn });
    expect(estado.status).toBe("conectado");
    expect(fetchFn).toHaveBeenCalledWith(
      "http://127.0.0.1:5189/saude",
      expect.objectContaining({
        headers: { "X-Corta-Token": "salvo-123" },
      }),
    );
  });
});
