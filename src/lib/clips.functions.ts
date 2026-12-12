import { createServerFn } from "@tanstack/react-start";
import { getRequest, setResponseHeaders, setResponseStatus } from "@tanstack/react-start/server";
import { hasValidPrivateTestSession } from "./private-test-session.server";

import { normalizeClips } from "./clips";

import {
  MAX_CLIP_AI_RETRIES,
  MAX_CLIP_OUTPUT_TOKENS,
  buildFindClipsInstructions,
  buildFindClipsPrompt,
  findClipsInputSchema,
  findClipsOutputSchema,
  type SerializableClip,
} from "./find-clips-shared";

export * from "./find-clips-shared";

export const findClips = createServerFn({ method: "POST" })
  .validator((input: unknown) => findClipsInputSchema.parse(input))
  .handler(async ({ data }) => {
    // DECISÃO P0-1 (10/12/2026): caminho congelado na fase privada.
    // A seleção oficial de cortes é POST /api/find-clips (Gemini).
    // Esta server function NÃO deve ser chamada pela UI até nova decisão.
    // Autenticação alinhada à rota: somente sessão do operador.
    const request = getRequest();
    setResponseHeaders(new Headers({ "Cache-Control": "no-store" }));
    if (!(await hasValidPrivateTestSession(request))) {
      setResponseStatus(401);
      return {
        ok: false as const,
        message: "Libere o acesso privado de testes antes de selecionar cortes.",
      };
    }
    if (
      !data.consent ||
      data.consent.acceptedFreeTierDataUse !== true ||
      data.consent.videoVisibility !== "test"
    ) {
      setResponseStatus(400);
      return {
        ok: false as const,
        message:
          "Antes de enviar a transcrição e os quadros ao Google Gemini, confirme o uso do nível gratuito para este vídeo de teste.",
      };
    }

    const { generateText, Output, NoObjectGeneratedError } = await import("ai");
    const { createResponsesProvider, CHAT_MODEL, describeAiError } =
      await import("./ai-gateway.server");

    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) return { ok: false as const, message: "IA não configurada." };

    const instructions = buildFindClipsInstructions(data);

    const prompt = buildFindClipsPrompt(data);

    try {
      const provider = createResponsesProvider(apiKey);
      const aiSignal = AbortSignal.any([request.signal, AbortSignal.timeout(90_000)]);
      const result = await generateText({
        model: provider.responses(CHAT_MODEL),
        abortSignal: aiSignal,
        instructions,
        prompt,
        output: Output.object({ schema: findClipsOutputSchema }),
        maxOutputTokens: MAX_CLIP_OUTPUT_TOKENS,
        maxRetries: MAX_CLIP_AI_RETRIES,
        providerOptions: { openai: { store: false } },
      });
      const output = await result.output;
      const normalizedClips = normalizeClips(output.clips, data.duration)
        .filter(
          (clip) =>
            clip.end - clip.start >= data.minClipSeconds &&
            clip.end - clip.start <= data.maxClipSeconds,
        )
        .slice(0, data.maxClips);
      if (!normalizedClips.length)
        return { ok: false as const, message: "Não encontrei bons trechos neste vídeo." };
      const clips: SerializableClip[] = normalizedClips.map((clip) => ({
        id: clip.id,
        title: clip.title,
        hook: clip.hook,
        start: clip.start,
        end: clip.end,
        score: clip.score,
        reason: clip.reason,
        hashtags: clip.hashtags,
        ...(clip.cropKeyframes !== undefined ? { cropKeyframes: clip.cropKeyframes } : {}),
      }));
      return { ok: true as const, clips };
    } catch (error) {
      if (request.signal.aborted) throw error;
      if (NoObjectGeneratedError.isInstance(error)) {
        return {
          ok: false as const,
          message: "A IA não retornou cortes válidos. Tente novamente.",
        };
      }
      if (error instanceof Error && error.name === "AbortError") {
        return {
          ok: false as const,
          message: "A seleção de cortes excedeu o tempo limite. Tente novamente.",
        };
      }
      console.error("findClips failed");
      const { message } = describeAiError(error);
      return { ok: false as const, message };
    }
  });
