// Cliente do motor local do Corta (programa que roda no computador da pessoa).
// O motor é opcional: sem ele, o app continua funcionando só no navegador.
// Nenhuma função daqui pode travar a tela — erros viram mensagens simples.

import type { Segment, TimedWord } from "./clips";
export const MOTOR_LOCAL_URL = "http://127.0.0.1:5189";
export const MOTOR_LOCAL_TOKEN_KEY = "corta-motor-local-token";
const TIMEOUT_PADRAO_MS = 1500;

export type MotorLocalCapacidade = {
  disponivel: boolean;
  detalhe: string | null;
};

export type MotorLocalEstado =
  | { status: "nao-encontrado"; mensagem: string }
  | {
      status: "sem-pareamento";
      mensagem: string;
      versao: string | null;
      ffmpeg: MotorLocalCapacidade;
      whisper: MotorLocalCapacidade;
      baixar: MotorLocalCapacidade;
    }
  | {
      status: "conectado";
      mensagem: string;
      versao: string | null;
      ffmpeg: MotorLocalCapacidade;
      whisper: MotorLocalCapacidade;
      baixar: MotorLocalCapacidade;
    };

type SaudeMotor = {
  ok?: unknown;
  versao?: unknown;
  ffmpeg?: unknown;
  whisper?: unknown;
  baixar?: unknown;
};

export function lerTokenMotorLocal(): string {
  try {
    return window.localStorage.getItem(MOTOR_LOCAL_TOKEN_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function salvarTokenMotorLocal(token: string): void {
  try {
    const limpo = token.trim();
    if (limpo) window.localStorage.setItem(MOTOR_LOCAL_TOKEN_KEY, limpo);
    else window.localStorage.removeItem(MOTOR_LOCAL_TOKEN_KEY);
  } catch {
    // Sem armazenamento disponível o pareamento só vale nesta sessão.
  }
}

export function apagarTokenMotorLocal(): void {
  salvarTokenMotorLocal("");
}

export function cabecalhosMotorLocal(token: string): Record<string, string> {
  return token.trim() ? { "X-Corta-Token": token.trim() } : {};
}

export type MotorLocalFormato = "9:16" | "16:9" | "1:1";

/** Cue de legenda com tempos relativos ao início do corte (0 = início). */
export type MotorLocalCue = {
  inicio: number;
  fim: number;
  texto: string;
};

export type ExportarPeloMotorOpcoes = {
  arquivo: Blob;
  nomeArquivo?: string;
  /** Tempos absolutos no vídeo original, em segundos. */
  inicio: number;
  fim: number;
  formato: MotorLocalFormato;
  fundoDesfocado: boolean;
  brilho?: number | undefined;
  contraste?: number | undefined;
  saturacao?: number | undefined;
  velocidade?: number | undefined;
  cenas?: string | undefined;
  cenaLayout?: string | undefined;
  divididaAjuste?:
    | {
        splitTopOffsetX?: number | undefined;
        splitTopOffsetY?: number | undefined;
        splitTopZoom?: number | undefined;
        splitBottomOffsetX?: number | undefined;
        splitBottomOffsetY?: number | undefined;
        splitBottomZoom?: number | undefined;
      }
    | undefined;
  cenaTitulo?: string | undefined;
  ganchoFundo?: string | undefined;
  ganchoTexto?: string | undefined;
  cues?: MotorLocalCue[];
  token?: string;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
};

/**
 * Envia o arquivo e os parâmetros ao POST /exportar do motor e devolve o
 * MP4 gerado. Lança Error com mensagem simples em português em caso de falha,
 * para a tela oferecer a exportação pelo navegador.
 */
export async function exportarPeloMotor(opcoes: ExportarPeloMotorOpcoes): Promise<Blob> {
  if (!(opcoes.fim > opcoes.inicio)) {
    throw new Error("O trecho do corte está vazio. Ajuste o início e o fim.");
  }
  const token = (opcoes.token ?? lerTokenMotorLocal()).trim();
  const fetchFn = opcoes.fetchFn ?? fetch;
  const cues = opcoes.cues ?? [];
  const corpo = new FormData();
  corpo.append("arquivo", opcoes.arquivo, opcoes.nomeArquivo ?? "video.mp4");
  corpo.append("inicio", String(opcoes.inicio));
  corpo.append("fim", String(opcoes.fim));
  corpo.append("formato", opcoes.formato);
  corpo.append("fundo_desfocado", String(opcoes.fundoDesfocado));
  corpo.append("legenda_queimada", String(cues.length > 0));
  corpo.append("brilho", String(opcoes.brilho ?? 100));
  corpo.append("contraste", String(opcoes.contraste ?? 100));
  corpo.append("saturacao", String(opcoes.saturacao ?? 100));
  corpo.append("velocidade", String(opcoes.velocidade ?? 1));
  if (opcoes.cenas) corpo.append("cenas", opcoes.cenas);
  if (opcoes.cenaLayout) corpo.append("cenaLayout", opcoes.cenaLayout);
  corpo.append("splitTopOffsetX", String(opcoes.divididaAjuste?.splitTopOffsetX ?? 0));
  corpo.append("splitTopOffsetY", String(opcoes.divididaAjuste?.splitTopOffsetY ?? 0));
  corpo.append("splitTopZoom", String(opcoes.divididaAjuste?.splitTopZoom ?? 1));
  corpo.append("splitBottomOffsetX", String(opcoes.divididaAjuste?.splitBottomOffsetX ?? 0));
  corpo.append("splitBottomOffsetY", String(opcoes.divididaAjuste?.splitBottomOffsetY ?? 0));
  corpo.append("splitBottomZoom", String(opcoes.divididaAjuste?.splitBottomZoom ?? 1));
  if (opcoes.cenaTitulo) corpo.append("cenaTitulo", opcoes.cenaTitulo);
  if (opcoes.ganchoFundo) corpo.append("ganchoFundo", opcoes.ganchoFundo);
  if (opcoes.ganchoTexto) corpo.append("ganchoTexto", opcoes.ganchoTexto);
  corpo.append("legendas", JSON.stringify(cues));
  corpo.append("cues", JSON.stringify(cues));
  let resp: Response;
  try {
    resp = await fetchFn(`${MOTOR_LOCAL_URL}/exportar`, {
      method: "POST",
      headers: cabecalhosMotorLocal(token),
      body: corpo,
      signal: opcoes.signal ?? null,
    });
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === "AbortError") throw erro;
    throw new Error(
      "Não consegui falar com o motor neste computador. Confira se ele está aberto e tente de novo.",
    );
  }
  if (!resp.ok) throw new Error(await mensagemDeErroMotor(resp));
  const video = await resp.blob();
  if (video.size === 0) {
    throw new Error("O motor devolveu um arquivo vazio. Tente exportar pelo navegador.");
  }
  return video;
}

function capacidade(valor: unknown): MotorLocalCapacidade {
  if (typeof valor === "string" && valor.trim()) {
    return { disponivel: true, detalhe: valor.trim() };
  }
  return { disponivel: valor === true, detalhe: null };
}

function estadoDaSaude(saude: SaudeMotor, token: string): MotorLocalEstado {
  const base = {
    versao: typeof saude.versao === "string" && saude.versao.trim() ? saude.versao.trim() : null,
    ffmpeg: capacidade(saude.ffmpeg),
    whisper: capacidade(saude.whisper),
    baixar: capacidade(saude.baixar),
  };
  if (!token.trim()) {
    return {
      status: "sem-pareamento",
      mensagem:
        "Motor encontrado neste computador. Cole o código de pareamento que ele mostra para conectar.",
      ...base,
    };
  }
  return {
    status: "conectado",
    mensagem: "Motor conectado. Exportação rápida e transcrição local liberadas.",
    ...base,
  };
}

export type DetectarMotorLocalOpcoes = {
  /** Código a testar; sem ele, usa o código salvo no navegador. */
  token?: string;
  timeoutMs?: number;
  fetchFn?: typeof fetch;
};

/**
 * Procura o motor em 127.0.0.1:5189 com timeout curto.
 * Nunca lança: qualquer falha vira o estado "nao-encontrado".
 */
export async function detectarMotorLocal(
  opcoes: DetectarMotorLocalOpcoes = {},
): Promise<MotorLocalEstado> {
  const token = (opcoes.token ?? lerTokenMotorLocal()).trim();
  const fetchFn = opcoes.fetchFn ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opcoes.timeoutMs ?? TIMEOUT_PADRAO_MS);
  try {
    const resp = await fetchFn(`${MOTOR_LOCAL_URL}/saude`, {
      headers: cabecalhosMotorLocal(token),
      signal: controller.signal,
    });
    if (resp.status === 401 || resp.status === 403) {
      return {
        status: "sem-pareamento",
        mensagem: token
          ? "Motor encontrado, mas o código de pareamento não foi aceito. Confira o código mostrado pelo motor."
          : "Motor encontrado neste computador. Cole o código de pareamento que ele mostra para conectar.",
        versao: null,
        ffmpeg: { disponivel: false, detalhe: null },
        whisper: { disponivel: false, detalhe: null },
        baixar: { disponivel: false, detalhe: null },
      };
    }
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const saude = (await resp.json().catch(() => ({}))) as SaudeMotor;
    if (saude.ok === false) throw new Error("motor nao ok");
    return estadoDaSaude(saude, token);
  } catch {
    return {
      status: "nao-encontrado",
      mensagem:
        "Motor não encontrado neste computador. Sem ele, o Corta continua funcionando no navegador.",
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Mensagem simples, em português, para falhas ao falar com o motor. */
export async function mensagemDeErroMotor(resp: Response): Promise<string> {
  if (resp.status === 401 || resp.status === 403) {
    return "O motor recusou o código de pareamento. Confira o código em Configurações.";
  }
  const texto = await resp.text().catch(() => "");
  try {
    const dados = JSON.parse(texto) as { erro?: unknown; detail?: unknown };
    const detalhe =
      typeof dados.erro === "string"
        ? dados.erro
        : typeof dados.detail === "string"
          ? dados.detail
          : "";
    if (detalhe.trim()) return detalhe.trim();
  } catch {
    // Resposta sem JSON: usa a mensagem genérica abaixo.
  }
  return "O motor não conseguiu concluir. Tente de novo ou use o fluxo do navegador.";
}

export type MotorLocalTranscricao = {
  segments: Segment[];
  words: TimedWord[];
  language: string | null;
};

export type TranscreverPeloMotorOpcoes = {
  arquivo: Blob;
  nomeArquivo?: string;
  token?: string;
  fetchFn?: typeof fetch;
  signal?: AbortSignal;
  onProgresso?: (percentual: number) => void;
};

function numero(valor: unknown): number | null {
  return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

function textoDe(registro: Record<string, unknown>, chaves: string[]): string {
  for (const chave of chaves) {
    const valor = registro[chave];
    if (typeof valor === "string" && valor.trim()) return valor.trim();
  }
  return "";
}

function palavraDoMotor(valor: unknown): TimedWord | null {
  if (!valor || typeof valor !== "object") return null;
  const registro = valor as Record<string, unknown>;
  const word = textoDe(registro, ["palavra", "word", "texto", "text"]);
  const start = numero(registro["inicio"] ?? registro["start"]);
  const end = numero(registro["fim"] ?? registro["end"]);
  if (!word || start === null || end === null) return null;
  return { word, start, end: Math.max(end, start) };
}

/**
 * Converte a resposta do POST /transcrever (segmentos e palavras com
 * inicio/fim) para o mesmo formato usado pelo restante do app.
 */
export function converterTranscricaoMotor(dados: unknown): MotorLocalTranscricao {
  const raiz = dados && typeof dados === "object" ? (dados as Record<string, unknown>) : {};
  const segmentosBrutos = Array.isArray(raiz["segmentos"])
    ? raiz["segmentos"]
    : Array.isArray(raiz["segments"])
      ? raiz["segments"]
      : [];
  const segments: Segment[] = [];
  const words: TimedWord[] = [];
  for (const bruto of segmentosBrutos) {
    if (!bruto || typeof bruto !== "object") continue;
    const registro = bruto as Record<string, unknown>;
    const start = numero(registro["inicio"] ?? registro["start"]);
    const end = numero(registro["fim"] ?? registro["end"]);
    const text = textoDe(registro, ["texto", "text"]);
    if (start === null || end === null || !text) continue;
    segments.push({ start, end: Math.max(end, start), text });
    const palavras = Array.isArray(registro["palavras"])
      ? registro["palavras"]
      : Array.isArray(registro["words"])
        ? registro["words"]
        : [];
    for (const palavra of palavras) {
      const convertida = palavraDoMotor(palavra);
      if (convertida) words.push(convertida);
    }
  }
  const palavrasRaiz = Array.isArray(raiz["palavras"])
    ? raiz["palavras"]
    : Array.isArray(raiz["words"])
      ? raiz["words"]
      : [];
  if (words.length === 0) {
    for (const palavra of palavrasRaiz) {
      const convertida = palavraDoMotor(palavra);
      if (convertida) words.push(convertida);
    }
  }
  const language = textoDe(raiz, ["idioma", "language", "lingua"]);
  return { segments, words, language: language || null };
}

/**
 * Transcreve no motor local (POST /transcrever). Lança Error com mensagem
 * simples em português em caso de falha, para cair no fluxo atual.
 */
export async function transcreverPeloMotor(
  opcoes: TranscreverPeloMotorOpcoes,
): Promise<MotorLocalTranscricao> {
  const token = (opcoes.token ?? lerTokenMotorLocal()).trim();
  const fetchFn = opcoes.fetchFn ?? fetch;
  const corpo = new FormData();
  corpo.append("arquivo", opcoes.arquivo, opcoes.nomeArquivo ?? "video.mp4");
  corpo.append("idioma", "pt");
  corpo.append("language", "pt");

  const progressoId = opcoes.onProgresso
    ? `tr-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    : "";
  if (progressoId) corpo.append("progresso_id", progressoId);
  let consultarProgresso = Boolean(progressoId);
  const acompanharProgresso = (async () => {
    while (consultarProgresso) {
      await new Promise((resolve) => setTimeout(resolve, 700));
      if (!consultarProgresso) break;
      try {
        const r = await fetchFn(
          `${MOTOR_LOCAL_URL}/transcrever/progresso?id=${encodeURIComponent(progressoId)}`,
          { headers: cabecalhosMotorLocal(token) },
        );
        if (r.ok) {
          const d = (await r.json()) as { percentual?: unknown };
          if (typeof d.percentual === "number") opcoes.onProgresso?.(d.percentual);
        }
      } catch {
        /* progresso e opcional */
      }
    }
  })();
  let resp: Response;
  try {
    resp = await fetchFn(`${MOTOR_LOCAL_URL}/transcrever`, {
      method: "POST",
      headers: cabecalhosMotorLocal(token),
      body: corpo,
      signal: opcoes.signal ?? null,
    });
  } catch (erro) {
    if (erro instanceof DOMException && erro.name === "AbortError") throw erro;
    throw new Error(
      "Não consegui falar com o motor neste computador. Confira se ele está aberto e tente de novo.",
    );
  } finally {
    consultarProgresso = false;
    void acompanharProgresso;
  }
  if (!resp.ok) throw new Error(await mensagemDeErroMotor(resp));
  const dados: unknown = await resp.json().catch(() => null);
  const transcricao = converterTranscricaoMotor(dados);
  if (transcricao.segments.length === 0) {
    throw new Error("O motor não devolveu uma transcrição válida.");
  }
  return transcricao;
}

/** Link público de vídeo aceito pelo fluxo de baixar pelo motor. */
export function validarLinkPublico(valor: string): string | null {
  const texto = valor.trim();
  if (!texto || texto.length > 2048 || /\s/.test(texto)) return null;
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (!url.hostname || url.username || url.password) return null;
  const host = url.hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local")) return null;
  if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return null;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
  return url.toString();
}

function nomeDoArquivoBaixado(resp: Response): string {
  const cabecalho = resp.headers.get("content-disposition") ?? "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(cabecalho);
  const simples = /filename="?([^";]+)"?/i.exec(cabecalho);
  const bruto = utf8?.[1] ?? simples?.[1] ?? "video-do-link.mp4";
  try {
    return decodeURIComponent(bruto).replace(/[\\/:*?"<>|]/g, "-");
  } catch {
    return "video-do-link.mp4";
  }
}

/**
 * Passo 55: pede ao motor local para baixar o vídeo do link e devolve
 * o arquivo pronto para o fluxo normal de vídeo local.
 */
export type ProgressoDownloadLink = {
  etapa: string;
  porcentagem: number | null;
  velocidade: string | null;
  eta: string | null;
  tamanho: string | null;
  concluido: boolean;
};

export function normalizarProgressoDownload(dados: unknown): ProgressoDownloadLink | null {
  if (!dados || typeof dados !== "object") return null;
  const bruto = (dados as { progresso?: unknown }).progresso;
  if (!bruto || typeof bruto !== "object") return null;
  const registro = bruto as Record<string, unknown>;
  const texto = (valor: unknown) => (typeof valor === "string" && valor.trim() ? valor : null);
  const numero =
    typeof registro["porcentagem"] === "number" && Number.isFinite(registro["porcentagem"])
      ? Math.min(100, Math.max(0, registro["porcentagem"]))
      : null;
  return {
    etapa: texto(registro["etapa"]) ?? "baixando o vídeo",
    porcentagem: numero,
    velocidade: texto(registro["velocidade"]),
    eta: texto(registro["eta"]),
    tamanho: texto(registro["tamanho"]),
    concluido: registro["concluido"] === true,
  };
}

export async function baixarVideoDoLink(
  link: string,
  opcoes: {
    token?: string;
    fetchFn?: typeof fetch;
    onProgresso?: (progresso: ProgressoDownloadLink) => void;
    intervaloProgressoMs?: number;
  } = {},
): Promise<File> {
  const url = validarLinkPublico(link);
  if (!url) throw new Error("Cole um link público válido (YouTube, TikTok, Instagram ou X).");
  const token = opcoes.token ?? lerTokenMotorLocal();
  if (!token) throw new Error("Abra o motor local para baixar o vídeo pelo link.");
  const fetchFn = opcoes.fetchFn ?? fetch;
  const progressoId = opcoes.onProgresso
    ? (globalThis.crypto?.randomUUID?.() ??
      `dl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`)
    : null;
  let consultar = progressoId !== null;
  const acompanhar = (async () => {
    while (consultar && progressoId) {
      await new Promise((resolve) => setTimeout(resolve, opcoes.intervaloProgressoMs ?? 700));
      if (!consultar) break;
      try {
        const respProgresso = await fetchFn(
          `${MOTOR_LOCAL_URL}/baixar-link/progresso?id=${encodeURIComponent(progressoId)}`,
          { headers: cabecalhosMotorLocal(token), signal: AbortSignal.timeout(5_000) },
        );
        if (respProgresso.ok) {
          const progresso = normalizarProgressoDownload(await respProgresso.json());
          if (progresso && consultar) opcoes.onProgresso?.(progresso);
        }
      } catch {
        // Motor antigo sem progresso: o download segue sem barrinha real.
      }
    }
  })();
  let resp: Response;
  try {
    resp = await fetchFn(`${MOTOR_LOCAL_URL}/baixar-link`, {
      method: "POST",
      headers: { ...cabecalhosMotorLocal(token), "Content-Type": "application/json" },
      body: JSON.stringify(progressoId ? { url, progresso_id: progressoId } : { url }),
      signal: AbortSignal.timeout(16 * 60_000),
    });
  } catch {
    throw new Error(
      "Não consegui falar com o motor para baixar o vídeo. Confira se ele está aberto e tente de novo.",
    );
  } finally {
    consultar = false;
    void acompanhar;
  }
  if (!resp.ok) {
    let mensagem = `O motor respondeu ${resp.status} ao baixar o link.`;
    try {
      const dados = (await resp.json()) as { erro?: string };
      if (dados.erro) mensagem = dados.erro;
    } catch {
      // mantém a mensagem padrão
    }
    throw new Error(mensagem);
  }
  const blob = await resp.blob();
  const cabecalhoNome = resp.headers.get("content-disposition") ?? "";
  const nome = decodeURIComponent(
    /filename\*=UTF-8''([^;]+)/i.exec(cabecalhoNome)?.[1] ??
      /filename="?([^";]+)"?/i.exec(cabecalhoNome)?.[1] ??
      "video-baixado.mp4",
  );
  if (progressoId) {
    opcoes.onProgresso?.({
      etapa: "download concluído",
      porcentagem: 100,
      velocidade: null,
      eta: null,
      tamanho: null,
      concluido: true,
    });
  }
  const tipo = resp.headers.get("content-type")?.split(";")[0]?.trim();
  return new File([blob], nome, { type: tipo?.startsWith("video/") ? tipo : "video/mp4" });
}
