import { afterEach, describe, expect, it, vi } from "vitest";
import {
  baixarVideoDoLink,
  detectarMotorLocal,
  exportarPeloMotor,
  lerTokenMotorLocal,
  salvarTokenMotorLocal,
  transcreverPeloMotor,
  validarLinkPublico,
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

describe("exportarPeloMotor", () => {
  it("envia arquivo, trecho, formato, fundo e cues e devolve o MP4", async () => {
    const fetchFn = vi.fn(
      async () => new Response(new Blob(["mp4"], { type: "video/mp4" }), { status: 200 }),
    );
    const video = await exportarPeloMotor({
      arquivo: new Blob(["origem"], { type: "video/mp4" }),
      nomeArquivo: "origem.mp4",
      inicio: 10,
      fim: 25.5,
      formato: "9:16",
      fundoDesfocado: true,
      cues: [{ inicio: 0, fim: 2, texto: "Olá" }],
      token: "abc",
      fetchFn,
    });
    expect(video.size).toBeGreaterThan(0);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:5189/exportar");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "X-Corta-Token": "abc" });
    const corpo = init.body as FormData;
    expect(corpo.get("inicio")).toBe("10");
    expect(corpo.get("fim")).toBe("25.5");
    expect(corpo.get("formato")).toBe("9:16");
    expect(corpo.get("fundo_desfocado")).toBe("true");
    expect(JSON.parse(String(corpo.get("cues")))).toEqual([{ inicio: 0, fim: 2, texto: "Olá" }]);
    expect(corpo.get("arquivo")).toBeInstanceOf(Blob);
  });

  it("transforma falha do motor em mensagem simples", async () => {
    const fetchFn = vi.fn(async () =>
      respostaJson({ erro: "FFmpeg não encontrado no motor." }, 500),
    );
    await expect(
      exportarPeloMotor({
        arquivo: new Blob(["x"]),
        inicio: 0,
        fim: 5,
        formato: "16:9",
        fundoDesfocado: false,
        token: "abc",
        fetchFn,
      }),
    ).rejects.toThrow("FFmpeg não encontrado no motor.");
  });
});

describe("transcreverPeloMotor", () => {
  it("converte segmentos e palavras com inicio/fim para o formato do app", async () => {
    const fetchFn = vi.fn(async () =>
      respostaJson({
        idioma: "pt",
        segmentos: [
          {
            inicio: 0,
            fim: 2.5,
            texto: "Olá mundo",
            palavras: [
              { palavra: "Olá", inicio: 0, fim: 1 },
              { palavra: "mundo", inicio: 1.2, fim: 2.5 },
            ],
          },
        ],
      }),
    );
    const resultado = await transcreverPeloMotor({
      arquivo: new Blob(["video"], { type: "video/mp4" }),
      nomeArquivo: "video.mp4",
      token: "abc",
      fetchFn,
    });
    expect(resultado.language).toBe("pt");
    expect(resultado.segments).toEqual([{ start: 0, end: 2.5, text: "Olá mundo" }]);
    expect(resultado.words).toEqual([
      { word: "Olá", start: 0, end: 1 },
      { word: "mundo", start: 1.2, end: 2.5 },
    ]);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://127.0.0.1:5189/transcrever");
    expect(init.headers).toEqual({ "X-Corta-Token": "abc" });
    expect((init.body as FormData).get("arquivo")).toBeInstanceOf(Blob);
  });

  it("falha com mensagem simples quando o motor nao devolve segmentos", async () => {
    const fetchFn = vi.fn(async () => respostaJson({ segmentos: [] }));
    await expect(
      transcreverPeloMotor({
        arquivo: new Blob(["x"]),
        token: "abc",
        fetchFn,
      }),
    ).rejects.toThrow("não devolveu uma transcrição válida");
  });
});

describe("baixar vídeo de link pelo motor (Passo 55)", () => {
  it("aceita link público e recusa rede local e outros protocolos", () => {
    expect(validarLinkPublico("https://www.youtube.com/watch?v=abc")).toContain("youtube");
    expect(validarLinkPublico("https://vimeo.com/123")).toContain("vimeo");
    expect(validarLinkPublico("http://localhost:5189/video")).toBeNull();
    expect(validarLinkPublico("http://192.168.0.10/video")).toBeNull();
    expect(validarLinkPublico("file:///tmp/video.mp4")).toBeNull();
    expect(validarLinkPublico("não é link")).toBeNull();
  });

  it("baixa pelo motor com token e devolve File de vídeo", async () => {
    const fetchFn = vi.fn(
      async () =>
        new Response(new Blob(["video"], { type: "video/mp4" }), {
          status: 200,
          headers: { "Content-Disposition": 'attachment; filename="Meu-Video.mp4"' },
        }),
    );
    const arquivo = await baixarVideoDoLink("https://www.youtube.com/watch?v=abc", {
      token: "abc",
      fetchFn: fetchFn as unknown as typeof fetch,
    });
    expect(arquivo).toBeInstanceOf(File);
    expect(arquivo.name).toBe("Meu-Video.mp4");
    expect(arquivo.type).toBe("video/mp4");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/baixar-link");
    expect(init.headers).toMatchObject({ "X-Corta-Token": "abc" });
    expect(JSON.parse(String(init.body)).url).toContain("youtube");
  });
});

describe("progresso do download pelo link (Passo 64)", () => {
  it("consulta /baixar-link/progresso e avisa porcentagem, velocidade e ETA", async () => {
    const vistos: Array<{
      porcentagem: number | null;
      velocidade: string | null;
      eta: string | null;
    }> = [];
    let corpoPost = "";
    const fetchFn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).includes("/baixar-link/progresso")) {
        return new Response(
          JSON.stringify({
            ok: true,
            progresso: {
              etapa: "baixando o vídeo",
              porcentagem: 42.5,
              velocidade: "3.20MiB/s",
              eta: "00:37",
              tamanho: "80.00MiB",
              concluido: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      corpoPost = String(init?.body ?? "");
      await new Promise((resolve) => setTimeout(resolve, 40));
      return new Response(new Blob(["video"], { type: "video/mp4" }), {
        status: 200,
        headers: { "Content-Disposition": 'attachment; filename="video.mp4"' },
      });
    });
    const arquivo = await baixarVideoDoLink("https://www.youtube.com/watch?v=abc123", {
      token: "token-teste",
      fetchFn: fetchFn as unknown as typeof fetch,
      intervaloProgressoMs: 5,
      onProgresso: (progresso) => vistos.push(progresso),
    });
    expect(arquivo.name).toBe("video.mp4");
    expect(JSON.parse(corpoPost).progresso_id).toBeTruthy();
    expect(
      vistos.some(
        (p) => p.porcentagem === 42.5 && p.velocidade === "3.20MiB/s" && p.eta === "00:37",
      ),
    ).toBe(true);
    expect(vistos.at(-1)?.porcentagem).toBe(100);
  });
});
