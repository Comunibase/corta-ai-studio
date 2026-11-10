import { createMultimodalResultSchema, type MultimodalResult } from "./multimodal-contract";
import type { GeminiPilotConsent } from "./gemini-pilot.server";
import { parseYouTubeUrl } from "./youtube";

export const GEMINI_YOUTUBE_MODEL = "gemini-3.5-flash-lite";

export type GeminiYouTubePilotRequest = {
  url: string;
  duration: number;
  consent: GeminiPilotConsent;
  goal?: string;
};

const PROMPT = `Você é um editor de vídeos curtos (Reels, Shorts e TikTok).
Analise o vídeo público fornecido, combinando fala, áudio e conteúdo visual.
Escolha de 1 a 8 cortes autônomos, cada um entre 10 e 90 segundos, com início forte e final natural.
Use timestamps reais do vídeo, dentro da duração informada. Não invente falas, instrumentos, reações ou cenas.
Para cada corte retorne:
- title: até 60 caracteres
- hook: até 120 caracteres
- start e end: segundos
- score: inteiro ou número de 0 a 100
- reason: até 300 caracteres
- hashtags: 3 a 5 itens
- audioEvidence: 1 a 5 evidências audíveis, com start/end e description
- visualEvidence: 1 a 5 evidências visuais, com time e description
Evidências precisam estar dentro do corte e corresponder ao que realmente aparece/soa.
Retorne somente JSON válido: { "clips": [...] }.`;

export function buildGeminiYouTubeInteractionBody(request: GeminiYouTubePilotRequest) {
  if (!Number.isFinite(request.duration) || request.duration < 10 || request.duration > 30 * 60) {
    throw new RangeError("A duração do vídeo precisa ficar entre 10 segundos e 30 minutos.");
  }
  if (request.goal !== undefined && (typeof request.goal !== "string" || request.goal.length > 300)) {
    throw new RangeError("O objetivo do criador deve ter até 300 caracteres.");
  }
  if (request.consent?.acceptedFreeTierDataUse !== true ||
      !["public", "test"].includes(request.consent.videoVisibility)) {
    throw new Error("É necessário confirmar o uso do nível gratuito e informar que o vídeo é público ou de teste.");
  }
  const youtube = parseYouTubeUrl(request.url);
  if (!youtube) throw new TypeError("Informe um link válido do YouTube.");
  const goal = request.goal?.trim();
  const text = `${PROMPT}
Duração informada pelo aplicativo: ${request.duration.toFixed(1)} segundos.
${goal ? `Objetivo do criador: ${goal}\n` : ""}
Considere o vídeo completo e use os timestamps da fonte. Se o vídeo não estiver acessível/publicamente disponível, não invente resultados.`;

  return {
    model: GEMINI_YOUTUBE_MODEL,
    input: [
      { type: "text", text },
      { type: "video", uri: youtube.canonicalUrl },
    ],
    // Avoid storing this pilot interaction in Gemini's server-side history.
    store: false,
    generation_config: { temperature: 0.2 },
  };
}

function extractOutputText(payload: unknown): string {
  if (!payload || typeof payload !== "object") return "";
  const steps = (payload as { steps?: unknown }).steps;
  if (!Array.isArray(steps)) return "";
  const outputs = steps.filter((step) =>
    step && typeof step === "object" && (step as { type?: unknown }).type === "model_output"
  );
  const last = outputs.at(-1) as { content?: unknown } | undefined;
  if (!Array.isArray(last?.content)) return "";
  return last.content
    .filter((part): part is { type: string; text: string } =>
      !!part && typeof part === "object" &&
      (part as { type?: unknown }).type === "text" &&
      typeof (part as { text?: unknown }).text === "string"
    )
    .map((part) => part.text)
    .join("")
    .trim();
}

/** Server-only pilot. Call only after authentication and per-run consent are enforced. */
export async function analyzeYouTubeWithGeminiPilot(
  request: GeminiYouTubePilotRequest,
  apiKey: string,
  fetcher: typeof fetch = fetch,
  signal?: AbortSignal,
): Promise<MultimodalResult> {
  if (!apiKey.trim()) throw new Error("GEMINI_API_KEY não configurada.");
  const body = buildGeminiYouTubeInteractionBody(request);
  const response = await fetcher("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(body),
    signal,
  });
  if (!response.ok) throw new Error(`Gemini retornou HTTP ${response.status}.`);
  const text = extractOutputText(await response.json());
  if (!text) throw new Error("Gemini não retornou conteúdo analisável.");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Gemini retornou JSON inválido.");
  }
  return createMultimodalResultSchema(request.duration).parse(parsed);
}
