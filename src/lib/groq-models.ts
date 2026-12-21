// Passo 65 - rodizio de modelos gratuitos da Groq na transcricao.
//
// Escada conferida na documentacao oficial da Groq em 2026-12-16
// (console.groq.com/docs/models, /docs/speech-to-text e
// /docs/rate-limits): os unicos modelos Whisper de producao sao
// whisper-large-v3-turbo e whisper-large-v3, e os dois aparecem na
// tabela do plano gratuito (10 RPM, 100 RPD, 1.8K ASH, 7.2K ASD
// para cada um). Nao ha outro modelo Whisper gratuito/preview na
// doc oficial, entao a escada tem so esses dois, sem inventar nome.
// A chave e sempre a mesma, a do usuario: so o modelo muda.
export const GROQ_WHISPER_MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"] as const;

export type GroqWhisperModel = (typeof GROQ_WHISPER_MODELS)[number];

export type GroqModelRotationReason = "limite" | "timeout" | "indisponivel" | "temporario";

export interface GroqModelEvent {
  model: GroqWhisperModel;
  previousModel?: GroqWhisperModel | undefined;
  reason?: GroqModelRotationReason | undefined;
}

export interface GroqModelErrorLike {
  status: number | null;
  providerCode?: string | null;
  providerMessage?: string | null;
  message?: string;
}

// Ordem de tentativa a partir do modelo atual (o que funcionou por
// ultimo vem primeiro nos trechos seguintes, sem gastar cota do
// modelo que ja falhou a cada trecho).
export function groqModelOrder(start: GroqWhisperModel): GroqWhisperModel[] {
  const indice = GROQ_WHISPER_MODELS.indexOf(start);
  if (indice <= 0) return [...GROQ_WHISPER_MODELS];
  return [...GROQ_WHISPER_MODELS.slice(indice), ...GROQ_WHISPER_MODELS.slice(0, indice)];
}

function isGroqModelUnavailable(error: GroqModelErrorLike): boolean {
  if (error.status === 404) return true;
  const code = (error.providerCode ?? "").toLowerCase();
  if (
    code.includes("model") &&
    (code.includes("not_found") ||
      code.includes("decommission") ||
      code.includes("unavailable") ||
      code.includes("does_not_exist"))
  ) {
    return true;
  }
  const texto = `${error.providerMessage ?? ""} ${error.message ?? ""}`;
  return /\bmodel\b[^.]*\b(not found|decommission|unavailable|does not exist|no longer available)\b/i.test(
    texto,
  );
}

// So troca de modelo quando outro modelo pode resolver: limite
// gratuito (429), timeout, modelo indisponivel e falha temporaria
// (5xx/rede). Erro de chave (401/403) ou de audio (400 comum) nao
// troca: com a mesma chave e o mesmo audio, o outro modelo daria o
// mesmo erro.
export function groqRotationReason(error: GroqModelErrorLike): GroqModelRotationReason | null {
  if (error.status === 429) return "limite";
  if (error.status === 408 || error.status === 504 || error.providerCode === "timeout") {
    return "timeout";
  }
  if (isGroqModelUnavailable(error)) return "indisponivel";
  if (error.status === null || (error.status >= 500 && error.status <= 599)) {
    return "temporario";
  }
  return null;
}

export function announceGroqModel(event: GroqModelEvent): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<GroqModelEvent>("corta:groq-modelo", {
      detail: event,
    }),
  );
}

const MOTIVO_TROCA: Record<GroqModelRotationReason, string> = {
  limite: "atingiu o limite gratuito",
  timeout: "demorou demais para responder",
  indisponivel: "esta indisponivel",
  temporario: "falhou agora",
};

export function describeGroqModelEvent(event: GroqModelEvent): string {
  if (event.previousModel && event.reason) {
    return (
      `O modelo gratuito ${event.previousModel} da Groq ` +
      `${MOTIVO_TROCA[event.reason]}; trocando para ` +
      `${event.model} com a mesma chave...`
    );
  }
  return `Transcrevendo pela Groq com o modelo gratuito ${event.model}...`;
}
