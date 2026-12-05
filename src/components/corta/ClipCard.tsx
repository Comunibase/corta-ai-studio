import { Download, Flame } from "lucide-react";

import { formatTime, type Clip } from "@/lib/clips";
import { cn } from "@/lib/utils";

export function ClipCard({
  clip,
  index,
  active,
  onSelect,
}: {
  clip: Clip;
  index: number;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <div
      className={cn(
        "group w-full rounded-2xl border bg-card p-4 transition-all",
        active ? "border-primary shadow-glow" : "border-border hover:border-muted-foreground/40",
      )}
    >
      <button type="button" onClick={onSelect} className="w-full text-left">
        <div className="flex items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          <span className="text-cut">#{String(index + 1).padStart(2, "0")}</span>
          <span>{formatTime(clip.start)} → {formatTime(clip.end)}</span>
          <span>· {Math.round(clip.end - clip.start)}s</span>
          {clip.score > 0 && (
            <span className="ml-auto flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
              <Flame className="size-3" /> {clip.score}
            </span>
          )}
        </div>
        <h3 className="mt-2 text-lg font-bold leading-tight">{clip.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">“{clip.hook}”</p>
      </button>
      {clip.exportUrl && (
        <a
          href={clip.exportUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          <Download className="size-4" /> Baixar MP4
        </a>
      )}
    </div>
  );
}
