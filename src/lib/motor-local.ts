// Cliente do motor local do Corta (programa que roda no computador da pessoa).
// O motor é opcional: sem ele, o app continua funcionando só no navegador.
// Nenhuma função daqui pode travar a tela — erros viram mensagens simples.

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
    }
  | {
      status: "conectado";
      mensagem: string;
      versao: string | null;
      ffmpeg: MotorLocalCapacidade;
      whisper: MotorLocalCapacidade;
    };

type SaudeMotor = {
  ok?: unknown;
  versao?: unknown;
  ffmpeg?: unknown;
  whisper?: unknown;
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

function capacidade(valor: unknown): MotorLocalCapacidade {
  if (typeof valor === "string" && valor.trim()) {
    return { disponivel: true, detalhe: valor.trim() };
  }
  return { disponivel: valor === true, detalhe: null };
}

function estadoDaSaude(saude: SaudeMotor, token: string): MotorLocalEstado {
  const base = {
    versao:
      typeof saude.versao === "string" && saude.versao.trim()
        ? saude.versao.trim()
        : null,
    ffmpeg: capacidade(saude.ffmpeg),
    whisper: capacidade(saude.whisper),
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
