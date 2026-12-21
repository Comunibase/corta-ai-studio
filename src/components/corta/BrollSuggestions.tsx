import { useEffect, useState } from "react";
import { AlertTriangle, Check, KeyRound, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { readApiKey, resolveUserApiKey } from "@/lib/api-keys";
import {
  suggestBrollFromSpeech,
  type BrollSuggestion,
  type BrollTimeRange,
} from "@/lib/broll-suggestions";
import type { TimedWord } from "@/lib/clips";
import { downloadStockMedia, searchPixabayStock, type StockMediaItem } from "@/lib/pixabay-stock";

/**
 * Passo 30 — B-roll automático pela fala (Premium, sem bloquear uso).
 *
 * O botão analisa a transcrição do corte (chave Gemini do usuário quando
 * houver; senão, análise local por palavras-chave) e mostra cartões com o
 * trecho da fala, o tempo sugerido e miniaturas do banco Pixabay (Passo 44).
 * Aceitar baixa o item escolhido e entrega pelo mesmo caminho de arquivo
 * local (`onAccept`), já no tempo sugerido. Sem chave Pixabay, a sugestão
 * aparece com convite para cadastrar a chave — sem miniatura fingida.
 */

interface SuggestionCard {
  suggestion: BrollSuggestion;
  items: StockMediaItem[];
  selectedId: string | null;
  stockError: string | null;
}

function formatClipTime(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function BrollSuggestions({
  words,
  clipStart,
  clipEnd,
  existing,
  disabled = false,
  onAccept,
  onOpenSettings,
}: {
  words: TimedWord[];
  clipStart: number;
  clipEnd: number;
  existing: BrollTimeRange[];
  disabled?: boolean;
  onAccept: (file: File, suggestion: BrollSuggestion) => boolean;
  onOpenSettings?: (() => void) | undefined;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [cards, setCards] = useState<SuggestionCard[]>([]);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [hasPixabayKey, setHasPixabayKey] = useState(() => Boolean(readApiKey("pixabay")));

  // Voltar das Configurações com a chave cadastrada libera as miniaturas.
  useEffect(() => {
    const refresh = () => setHasPixabayKey(Boolean(readApiKey("pixabay")));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  async function handleSuggest() {
    if (loading || disabled) return;
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await suggestBrollFromSpeech(
        words,
        { clipStart, clipEnd, existing },
        { geminiApiKey: resolveUserApiKey("gemini") },
      );
      if (result.suggestions.length === 0) {
        setCards([]);
        setError(
          "Não encontramos momentos claros para ilustrar neste corte. Tente outro corte ou adicione B-roll manualmente.",
        );
        return;
      }
      setNotice(result.notice ?? null);
      const pixabayKey = readApiKey("pixabay");
      setHasPixabayKey(Boolean(pixabayKey));
      const nextCards = await Promise.all(
        result.suggestions.map(async (suggestion): Promise<SuggestionCard> => {
          if (!pixabayKey) {
            return { suggestion, items: [], selectedId: null, stockError: null };
          }
          try {
            let items = await searchPixabayStock({ apiKey: pixabayKey, query: suggestion.termEn });
            if (items.length === 0 && suggestion.termPt !== suggestion.termEn) {
              items = await searchPixabayStock({ apiKey: pixabayKey, query: suggestion.termPt });
            }
            const trimmed = items.slice(0, 6);
            return {
              suggestion,
              items: trimmed,
              selectedId: trimmed[0]?.id ?? null,
              stockError:
                trimmed.length === 0
                  ? `O banco não retornou imagens para “${suggestion.termPt}”.`
                  : null,
            };
          } catch (caught) {
            return {
              suggestion,
              items: [],
              selectedId: null,
              stockError:
                caught instanceof Error
                  ? caught.message
                  : "A busca no banco de imagens falhou. Tente de novo.",
            };
          }
        }),
      );
      setCards(nextCards);
    } catch (caught) {
      setCards([]);
      setError(
        caught instanceof Error
          ? caught.message
          : "Não foi possível sugerir B-roll agora. Tente de novo.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleAccept(card: SuggestionCard) {
    const item = card.items.find((candidate) => candidate.id === card.selectedId);
    if (!item || addingId) return;
    setAddingId(card.suggestion.id);
    try {
      const file = await downloadStockMedia(item);
      if (onAccept(file, card.suggestion)) {
        setCards((current) => current.filter((c) => c.suggestion.id !== card.suggestion.id));
        toast.success("B-roll adicionado no tempo sugerido. Ajuste a duração se quiser.");
      }
    } catch (caught) {
      toast.error(
        caught instanceof Error ? caught.message : "Não foi possível baixar esse item do banco.",
      );
    } finally {
      setAddingId(null);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-violet-500/30 bg-violet-500/5 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={handleSuggest} disabled={disabled || loading}>
          {loading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          Sugerir B-roll com IA
        </Button>
        <span className="rounded-full bg-gradient-to-r from-amber-400 to-violet-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-white">
          Premium
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        A partir da transcrição do corte, sugerimos até 5 momentos para ilustrar a fala, com tempo,
        duração curta e imagens do banco. Você aceita, troca a imagem ou descarta cada sugestão.
      </p>
      {notice ? <p className="text-xs text-amber-600 dark:text-amber-400">{notice}</p> : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      {cards.map((card) => {
        const { suggestion } = card;
        const duration = Math.round((suggestion.end - suggestion.start) * 10) / 10;
        return (
          <article
            key={suggestion.id}
            className="space-y-2 rounded-lg border border-border bg-background/60 p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-1">
                <p className="text-sm font-medium">
                  {formatClipTime(suggestion.start - clipStart)} · {duration}s · “
                  {suggestion.termPt}”
                  <span className="text-muted-foreground"> ({suggestion.termEn})</span>
                </p>
                <p className="text-xs italic text-muted-foreground">“{suggestion.quote}”</p>
                <p className="text-[11px] text-muted-foreground">
                  {suggestion.source === "gemini"
                    ? "Sugerido pela IA com a sua chave Gemini."
                    : "Sugerido pela análise local da fala."}
                </p>
              </div>
              <button
                type="button"
                aria-label="Descartar sugestão"
                className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() =>
                  setCards((current) => current.filter((c) => c.suggestion.id !== suggestion.id))
                }
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {suggestion.overlapsExisting ? (
              <p className="flex items-center gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                Este tempo cruza um B-roll que já existe no corte. Aceitar vai sobrepor os dois.
              </p>
            ) : null}
            {!hasPixabayKey ? (
              <div className="space-y-2 rounded-md border border-dashed border-border p-3 text-xs text-muted-foreground">
                <p>
                  Cadastre sua chave Pixabay para ver miniaturas do banco e aceitar esta sugestão.
                </p>
                {onOpenSettings ? (
                  <Button type="button" onClick={onOpenSettings}>
                    <KeyRound className="h-4 w-4" />
                    Cadastrar chave Pixabay
                  </Button>
                ) : null}
              </div>
            ) : card.stockError ? (
              <p className="text-xs text-destructive">{card.stockError}</p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {card.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    title={`${item.title} — ${item.author} (Pixabay). Clique para trocar a imagem.`}
                    aria-pressed={card.selectedId === item.id}
                    className={`overflow-hidden rounded-md border-2 ${
                      card.selectedId === item.id
                        ? "border-violet-500"
                        : "border-transparent opacity-80 hover:opacity-100"
                    }`}
                    onClick={() =>
                      setCards((current) =>
                        current.map((c) =>
                          c.suggestion.id === suggestion.id ? { ...c, selectedId: item.id } : c,
                        ),
                      )
                    }
                  >
                    <img
                      src={item.thumbUrl}
                      alt={item.title || suggestion.termPt}
                      loading="lazy"
                      className="aspect-video w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={!card.selectedId || addingId !== null || disabled}
                onClick={() => void handleAccept(card)}
              >
                {addingId === suggestion.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                Aceitar neste tempo
              </Button>
              <button
                type="button"
                className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                onClick={() =>
                  setCards((current) => current.filter((c) => c.suggestion.id !== suggestion.id))
                }
              >
                Descartar
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
