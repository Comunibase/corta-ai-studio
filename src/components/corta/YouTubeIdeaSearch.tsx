import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Sparkles, Youtube } from "lucide-react";

import { buildYouTubeSearchUrl } from "@/lib/ideas";
import {
  getYouTubeSearchErrorMessage,
  normalizeYouTubeSearchResults,
  type YouTubeSearchResult,
} from "@/lib/youtube-search";

type SearchState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "success"; results: YouTubeSearchResult[] }
  | { status: "error"; message: string };

// Resultados de referência dentro do app: miniatura, título, canal e
// link para abrir no YouTube. Nenhum vídeo é baixado aqui.
export function YouTubeIdeaSearch({
  query,
  onUseTitle,
}: {
  query: string | null;
  onUseTitle: (title: string) => void;
}) {
  const [state, setState] = useState<SearchState>({ status: "idle" });

  useEffect(() => {
    if (!query) {
      setState({ status: "idle" });
      return;
    }
    const controller = new AbortController();
    setState({ status: "loading" });
    void (async () => {
      try {
        const response = await fetch(
          `/api/youtube-search?q=${encodeURIComponent(query)}`,
          { signal: controller.signal },
        );
        const payload: unknown = await response.json().catch(() => null);
        if (!response.ok) {
          setState({
            status: "error",
            message: getYouTubeSearchErrorMessage(payload, response.status),
          });
          return;
        }
        setState({ status: "success", results: normalizeYouTubeSearchResults(payload) });
      } catch (error) {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message:
            error instanceof Error && error.name === "AbortError"
              ? "A busca demorou demais. Tente de novo, ou abra a busca direto no YouTube."
              : getYouTubeSearchErrorMessage(null, 502),
        });
      }
    })();
    return () => controller.abort();
  }, [query]);

  if (!query) return null;

  return (
    <div className="mt-4" aria-live="polite">
      {state.status === "loading" ? (
        <p className="flex items-center gap-2 text-sm text-violet-100/80" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          Buscando vídeos de referência para “{query}”…
        </p>
      ) : null}

      {state.status === "error" ? (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300/30 bg-amber-400/10 p-4 text-sm leading-6 text-amber-100"
        >
          <p>{state.message}</p>
          <p className="mt-1 text-amber-100/70">
            As sugestões locais abaixo continuam funcionando sem rede.
          </p>
        </div>
      ) : null}

      {state.status === "success" && state.results.length === 0 ? (
        <p
          role="status"
          className="rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-6 text-violet-100/80"
        >
          Nenhum vídeo encontrado para “{query}”. Tente outro tema ou abra a busca direto
          no YouTube.
        </p>
      ) : null}

      {state.status === "success" && state.results.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {state.results.map((result) => {
            const meta = [
              result.channel || "Canal não informado",
              result.durationLabel,
              result.viewCountLabel,
              result.publishedLabel,
            ]
              .filter(Boolean)
              .join(" • ");
            return (
              <article
                key={result.id}
                className="glass-card flex flex-col overflow-hidden rounded-[24px]"
              >
                <a href={result.url} target="_blank" rel="noreferrer" className="block">
                  <img
                    src={result.thumbnailUrl}
                    alt={`Miniatura de ${result.title}`}
                    loading="lazy"
                    className="aspect-video w-full object-cover"
                  />
                </a>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-sm font-bold leading-6 text-white">{result.title}</h3>
                  <p className="mt-1 text-xs leading-5 text-violet-200/70">{meta}</p>
                  <div className="mt-4 flex flex-wrap gap-2 pt-1 mt-auto">
                    <a
                      href={result.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-bold text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      Abrir no YouTube
                    </a>
                    <button
                      type="button"
                      onClick={() => onUseTitle(result.title)}
                      className="inline-flex min-h-10 items-center gap-2 rounded-full border border-cyan-300/30 bg-cyan-400/10 px-3 text-xs font-bold text-cyan-200"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      Usar título como tema
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : null}

      <a
        href={buildYouTubeSearchUrl(query)}
        target="_blank"
        rel="noreferrer"
        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-cyan-300 underline"
      >
        <Youtube className="h-4 w-4" aria-hidden="true" />
        Abrir esta busca no YouTube
      </a>
    </div>
  );
}
