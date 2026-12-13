import { useEffect, useState } from "react";
import { Clapperboard, Image as ImageIcon, KeyRound, Loader2, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { readApiKey } from "@/lib/api-keys";
import { downloadStockMedia, searchPixabayStock, type StockMediaItem } from "@/lib/pixabay-stock";

/**
 * Busca no banco de imagem e vídeo (Pixabay) da aba B-roll, com a chave do
 * usuário guardada neste navegador. Ao escolher um item, o arquivo é
 * baixado para Blob e entra pelo mesmo caminho de um arquivo local
 * (`onAdd`), com os mesmos limites e o mesmo modelo de inserção.
 */
export function StockBrollSearch({
  onAdd,
  disabled = false,
  onOpenSettings,
}: {
  onAdd: (file: File) => boolean;
  disabled?: boolean;
  onOpenSettings?: (() => void) | undefined;
}) {
  const [hasKey, setHasKey] = useState(() => Boolean(readApiKey("pixabay")));
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<StockMediaItem[]>([]);
  const [searchedQuery, setSearchedQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  // Voltar das Configurações com a chave cadastrada libera a busca na hora.
  useEffect(() => {
    const refresh = () => setHasKey(Boolean(readApiKey("pixabay")));
    refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  async function handleSearch(event: React.FormEvent) {
    event.preventDefault();
    const term = query.trim();
    if (!term || searching) return;
    const apiKey = readApiKey("pixabay");
    if (!apiKey) {
      setHasKey(false);
      return;
    }
    setSearching(true);
    setError(null);
    try {
      setItems(await searchPixabayStock({ apiKey, query: term }));
      setSearchedQuery(term);
    } catch (caught) {
      setItems([]);
      setSearchedQuery(term);
      setError(
        caught instanceof Error
          ? caught.message
          : "A busca na Pixabay falhou. Tente de novo.",
      );
    } finally {
      setSearching(false);
    }
  }

  async function handleChoose(item: StockMediaItem) {
    if (disabled || addingId) return;
    setAddingId(item.id);
    try {
      const file = await downloadStockMedia(item);
      if (onAdd(file)) toast.success("B-roll do banco adicionado ao corte.");
    } catch (caught) {
      toast.error(
        caught instanceof Error
          ? caught.message
          : "Não foi possível baixar o arquivo da Pixabay. Tente outro item.",
      );
    } finally {
      setAddingId(null);
    }
  }

  if (!hasKey) {
    return (
      <div className="rounded-xl border border-dashed p-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <KeyRound className="h-4 w-4" /> Banco de imagem e vídeo (Pixabay)
        </p>
        <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
          Cadastre sua chave gratuita da Pixabay nas Configurações para buscar fotos e vídeos de
          B-roll aqui no editor. A chave fica só neste navegador. O envio de arquivo local
          continua funcionando normalmente.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {onOpenSettings && (
            <Button type="button" size="sm" onClick={onOpenSettings}>
              Cadastrar chave nas Configurações
            </Button>
          )}
          <Button type="button" size="sm" variant="outline" asChild>
            <a href="https://pixabay.com/api/docs/" target="_blank" rel="noreferrer">
              Pegar chave gratuita
            </a>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border p-4">
      <p className="text-sm font-medium">Banco de imagem e vídeo (Pixabay)</p>
      <form className="mt-3 flex gap-2" onSubmit={handleSearch}>
        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder='Buscar no banco: "praia", "escritório"…'
          aria-label="Buscar fotos e vídeos no banco da Pixabay"
        />
        <Button type="submit" disabled={searching || !query.trim()}>
          {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Buscar
        </Button>
      </form>
      {disabled && (
        <p className="mt-2 text-xs text-muted-foreground">
          Este corte já tem 3 inserções de B-roll. Remova uma para adicionar do banco.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-xs leading-5 text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {!error && searchedQuery && items.length === 0 && !searching && (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Nenhum resultado na Pixabay para “{searchedQuery}”. Tente outro termo.
        </p>
      )}
      {items.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={disabled || addingId !== null}
              onClick={() => void handleChoose(item)}
              className="group overflow-hidden rounded-lg border text-left disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={`Adicionar ${item.kind === "video" ? "vídeo" : "foto"} de ${item.author} como B-roll`}
              title={`${item.title} — ${item.author} · Pixabay`}
            >
              <span className="relative block aspect-video overflow-hidden bg-muted">
                <img
                  src={item.thumbUrl}
                  alt={item.title}
                  loading="lazy"
                  className="h-full w-full object-cover"
                />
                <span className="absolute left-1.5 top-1.5 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                  {item.kind === "video" ? (
                    <>
                      <Clapperboard className="h-3 w-3" /> Vídeo
                    </>
                  ) : (
                    <>
                      <ImageIcon className="h-3 w-3" /> Foto
                    </>
                  )}
                </span>
                {item.kind === "video" && item.durationSeconds !== null && (
                  <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] text-white">
                    {Math.round(item.durationSeconds)}s
                  </span>
                )}
                {addingId === item.id && (
                  <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </span>
                )}
              </span>
              <span className="block truncate px-2 py-1.5 text-[11px] text-muted-foreground">
                {item.author} · Pixabay</span>
            </button>
          ))}
        </div>
      )}
      <p className="mt-3 text-[11px] leading-4 text-muted-foreground">
        Fotos e vídeos fornecidos pela{" "}
        <a
          href="https://pixabay.com/"
          target="_blank"
          rel="noreferrer"
          className="font-medium underline underline-offset-2"
        >
          Pixabay
        </a>
        . Ao escolher, o arquivo é baixado para este aparelho e entra como B-roll do corte.
      </p>
    </div>
  );
}
