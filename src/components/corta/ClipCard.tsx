import { Check, Download, Film, Pencil, Play } from "lucide-react";

import { formatTime, type Clip } from "@/lib/clips";
import { cn } from "@/lib/utils";

type ClipCardOrientation = "vertical" | "horizontal";

export function ClipCard({
  clip,
  index,
  active,
  onSelect,
  thumbnailUrl,
  rank,
  orientation = "vertical",
  exported,
  isActive,
  progress,
}: {
  clip: Clip;
  index: number;
  active: boolean;
  onSelect: () => void;
  /** URL da miniatura capturada do corte (ver `captureClipThumbnail`). */
  thumbnailUrl?: string;
  /** Posição no ranking; quando omitida, usa `index + 1`. */
  rank?: number;
  /** Proporção do pôster: `vertical` (9:16) ou `horizontal` (16:9). */
  orientation?: ClipCardOrientation;
  /** Marca o corte como exportado; quando omitida, usa `clip.exportUrl`. */
  exported?: boolean;
  /** Alias de `active` para o estado selecionado. */
  isActive?: boolean;
  /** Progresso da exportação, de 0 a 100. */
  progress?: number;
}) {
  const isSelected = isActive ?? active;
  const isExported = exported ?? Boolean(clip.exportUrl);
  const displayRank = rank ?? index + 1;
  const showRank = displayRank >= 1 && displayRank <= 3;
  const durationSeconds = Math.max(0, Math.round(clip.end - clip.start));
  const progressValue = isExported
    ? 100
    : Math.min(100, Math.max(0, progress ?? 0));
  const showProgress = isExported || progress !== undefined;
  const thumbnailAlt = `Quadro do corte ${index + 1} aos ${Math.round(clip.start)} segundos`;
  const hashtagsText = clip.hashtags
    .map((tag) => (tag.startsWith("#") ? tag : `#${tag}`))
    .join(" ");

  return (
    <article
      className={cn(
        "card-netflix netflix-poster-card group relative w-full overflow-hidden border border-border bg-card text-left transition-all duration-200 hover:scale-[1.03] focus-within:ring-2 focus-within:ring-primary motion-reduce:transition-none motion-reduce:hover:scale-100",
        isSelected && "border-primary ring-2 ring-primary",
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Selecionar corte ${index + 1}: ${clip.title}`}
        aria-pressed={isSelected}
        className="block w-full touch-manipulation cursor-pointer text-left focus-visible:outline-none"
      >
        <div
          className={cn(
            "relative w-full overflow-hidden",
            orientation === "horizontal" ? "aspect-video" : "aspect-[9/16]",
          )}
        >
          {thumbnailUrl ? (
            <img
              src={thumbnailUrl}
              alt={thumbnailAlt}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 lg:group-hover:scale-105"
            />
          ) : (
            <div className="gradient-highlight absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
              <Film className="size-10 opacity-80" aria-hidden="true" />
              <span className="font-mono text-xs">
                {formatTime(clip.start)} → {formatTime(clip.end)}
              </span>
            </div>
          )}
          <div
            className="thumb-gradient absolute inset-0"
            aria-hidden="true"
          />
          <div className="absolute left-3 top-3 flex flex-col items-start gap-2">
            {clip.score > 0 && (
              <span className="rounded-full bg-[#0A0822]/80 px-2 py-0.5 font-mono text-xs text-white backdrop-blur-sm">
                ★ {clip.score}
              </span>
            )}
            {isSelected && (
              <span className="gradient-highlight rounded-full px-2 py-0.5 text-[11px] font-semibold text-white">
                A editar
              </span>
            )}
          </div>
          {showRank && (
            <span
              className="absolute right-3 top-2 text-5xl font-black leading-none text-white drop-shadow-lg"
              aria-label={`Posição ${displayRank} no ranking`}
            >
              #{displayRank}
            </span>
          )}
          <span className="absolute bottom-3 right-3 rounded-md bg-[#0A0822]/80 px-1.5 py-0.5 font-mono text-[11px] text-white backdrop-blur-sm">
            {durationSeconds}s
          </span>
          <div className="absolute inset-x-0 bottom-0 p-4 pr-16 text-white">
            <p className="font-mono text-[11px] uppercase tracking-wider text-white/70">
              #{String(index + 1).padStart(2, "0")} · {formatTime(clip.start)} →{" "}
              {formatTime(clip.end)}
            </p>
            <h3 className="mt-1 line-clamp-2 text-base font-bold leading-tight">
              {clip.title}
            </h3>
            <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-[#CFC7E6]">
              “{clip.hook}”
            </p>
          </div>
        </div>
      </button>
      <div
        className={cn(
          "pointer-events-none visible absolute inset-x-0 top-0 z-10 flex flex-col items-center justify-center gap-3 opacity-100 transition-opacity duration-200 lg:invisible lg:opacity-0 lg:group-hover:visible lg:group-hover:opacity-100 lg:group-focus-within:visible lg:group-focus-within:opacity-100 motion-reduce:transition-none",
          orientation === "horizontal" ? "aspect-video" : "aspect-[9/16]",
        )}
      >
        <button
          type="button"
          onClick={onSelect}
          aria-label={`Reproduzir corte ${index + 1}: ${clip.title}`}
          className="pointer-events-auto flex size-14 items-center justify-center rounded-full bg-white text-black shadow-lg transition-transform duration-200 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary motion-reduce:transition-none motion-reduce:hover:scale-100"
        >
          <Play className="ml-0.5 size-6 fill-current" aria-hidden="true" />
        </button>
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onSelect}
            aria-label={`Editar corte ${index + 1}`}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#0A0822]/85 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm ring-1 ring-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Pencil className="size-3.5" aria-hidden="true" /> Editar
          </button>
          {clip.exportUrl && (
            <a
              href={clip.exportUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Baixar MP4 do corte ${index + 1}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[#0A0822]/85 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur-sm ring-1 ring-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <Download className="size-3.5" aria-hidden="true" /> Baixar
            </a>
          )}
        </div>
      </div>
      <div className="space-y-2 p-4">
        {clip.hashtags.length > 0 && (
          <p className="truncate text-xs text-muted-foreground">{hashtagsText}</p>
        )}
        {clip.reason && (
          <p className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
            {clip.reason}
          </p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {isExported ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <Check className="size-3" aria-hidden="true" /> MP4 pronto
            </span>
          ) : (
            <span className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Corte #{String(index + 1).padStart(2, "0")}
            </span>
          )}
          {clip.exportUrl && (
            <a
              href={clip.exportUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Baixar MP4 do corte ${index + 1}`}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <Download className="size-4" aria-hidden="true" /> Baixar MP4
            </a>
          )}
        </div>
      </div>
      {showProgress && (
        <div
          className="h-1 w-full bg-white/10"
          role="progressbar"
          aria-valuenow={progressValue}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Progresso de exportação do corte ${index + 1}`}
        >
          <div
            className="gradient-highlight h-full transition-[width] duration-200 motion-reduce:transition-none"
            style={{ width: `${progressValue}%` }}
          />
        </div>
      )}
    </article>
  );
}
