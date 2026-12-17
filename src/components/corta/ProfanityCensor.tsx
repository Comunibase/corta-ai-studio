import { useMemo } from "react";
import { Crown } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { formatTime, type ClipAudioSettings, type TimedWord } from "@/lib/clips";
import { findProfanityHits, maskProfanityWord, type CensorMode } from "@/lib/profanity";

/**
 * Censura automática de palavrões (Premium, sem bloquear o uso).
 * Interruptor desligado por padrão, persistido por corte nos ajustes de
 * áudio. Mostra quantos palavrões foram encontrados, a lista com tempos e
 * permite desmarcar um falso positivo. A legenda da prévia já sai mascarada;
 * o apito/silêncio no áudio vale no export (individual e em lote).
 */
export function ProfanityCensor({
  audioSettings,
  words,
  clipStart,
  onChange,
}: {
  audioSettings: ClipAudioSettings;
  words: TimedWord[];
  clipStart: number;
  onChange: (patch: Partial<ClipAudioSettings>) => void;
}) {
  const enabled = audioSettings.censorProfanity ?? false;
  const mode: CensorMode = audioSettings.censorMode ?? "beep";
  const excluded = useMemo(
    () => new Set(audioSettings.censorExcluded ?? []),
    [audioSettings.censorExcluded],
  );
  const hits = useMemo(() => findProfanityHits(words), [words]);
  const activeCount = hits.filter((hit) => !excluded.has(hit.key)).length;
  const hasTranscript = words.length > 0;

  const toggleHit = (key: string, censored: boolean) => {
    const next = new Set(excluded);
    if (censored) next.delete(key);
    else next.add(key);
    onChange({ censorExcluded: [...next] });
  };

  return (
    <div className="rounded-xl border border-border p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-sm font-medium">
            Censurar palavrões
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
              <Crown className="h-3 w-3" /> Premium
            </span>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {hasTranscript
              ? hits.length === 0
                ? "Nenhum palavrão encontrado neste corte."
                : `${hits.length} ${hits.length === 1 ? "palavrão encontrado" : "palavrões encontrados"} neste corte${enabled ? `, ${activeCount} ${activeCount === 1 ? "será censurado" : "serão censurados"}` : ""}.`
              : "Sem transcrição neste corte: transcreva o vídeo para detectar os palavrões."}
          </p>
        </div>
        <Switch
          checked={enabled}
          disabled={!hasTranscript}
          onCheckedChange={(checked) => onChange({ censorProfanity: checked })}
          aria-label="Censurar palavrões"
        />
      </div>
      {enabled && hasTranscript && (
        <div className="mt-3 space-y-3">
          <div className="flex gap-2" role="radiogroup" aria-label="Modo de censura">
            {(
              [
                { value: "beep", label: "Apito" },
                { value: "silence", label: "Silêncio" },
              ] as { value: CensorMode; label: string }[]
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                onClick={() => onChange({ censorMode: option.value })}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  mode === option.value
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            A legenda da prévia já sai mascarada (ex.: p***a). O{" "}
            {mode === "beep" ? "apito" : "silêncio"} no áudio vale no export, individual e em lote.
          </p>
          {hits.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
              {hits.map((hit) => {
                const censored = !excluded.has(hit.key);
                return (
                  <li key={hit.key} className="flex items-center justify-between gap-3 text-xs">
                    <span className={censored ? "" : "text-muted-foreground line-through"}>
                      {maskProfanityWord(hit.word)}{" "}
                      <span className="text-muted-foreground">
                        em {formatTime(Math.max(0, hit.start - clipStart))}
                      </span>
                    </span>
                    <label className="flex items-center gap-1.5 text-muted-foreground">
                      <input
                        type="checkbox"
                        checked={censored}
                        onChange={(event) => toggleHit(hit.key, event.target.checked)}
                        aria-label={`Censurar ocorrência em ${formatTime(Math.max(0, hit.start - clipStart))}`}
                      />
                      Censurar
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
