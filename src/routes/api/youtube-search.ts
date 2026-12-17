import { createFileRoute } from "@tanstack/react-router";

import { isSameOriginBrowserRequest } from "@/lib/request-origin.server";
import {
  normalizeYouTubeSearchQuery,
  searchYouTubeIdeas,
  YouTubeSearchError,
  YOUTUBE_SEARCH_MAX_QUERY_LENGTH,
} from "@/lib/youtube-search";

function jsonResponse(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

// Busca de ideias/referências: consulta a página pública de resultados
// no servidor e devolve só título, canal, miniatura e link. Nenhum vídeo
// é baixado e nenhum segredo vai para o cliente (não há chave nova: a
// rota de análise usa o Gemini, que não serve para buscar).
export const Route = createFileRoute("/api/youtube-search")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!isSameOriginBrowserRequest(request)) {
          return jsonResponse({ error: "Origem da solicitação não permitida." }, 403);
        }
        const rawQuery = new URL(request.url).searchParams.get("q") ?? "";
        if (rawQuery.length > YOUTUBE_SEARCH_MAX_QUERY_LENGTH * 4) {
          return jsonResponse({ error: "Busca muito longa. Encurte o tema e tente de novo." }, 400);
        }
        const query = normalizeYouTubeSearchQuery(rawQuery);
        if (!query) {
          return jsonResponse({ error: "Digite um tema para buscar no YouTube." }, 400);
        }
        try {
          const outcome = await searchYouTubeIdeas(query, (url) =>
            fetch(url, {
              headers: {
                accept: "text/html",
                "accept-language": "pt-BR,pt;q=0.9",
                "user-agent":
                  "Mozilla/5.0 (compatible; CortaAI/1.0; +https://www.youtube.com/results)",
              },
              signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
            }),
          );
          return jsonResponse(outcome, 200);
        } catch (error) {
          if (request.signal.aborted) return new Response(null, { status: 499 });
          if (error instanceof YouTubeSearchError) {
            return jsonResponse({ error: error.message }, error.status);
          }
          return jsonResponse(
            {
              error:
                "A busca no YouTube está indisponível agora. Tente de novo em instantes, ou abra a busca direto no YouTube.",
            },
            502,
          );
        }
      },
    },
  },
});
