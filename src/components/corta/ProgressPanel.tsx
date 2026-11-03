import { Check, Loader2 } from "lucide-react";

import { cn } from "@/lib/utils";

export type Stage = "decoding" | "transcribing" | "finding";

const STEPS: { key: Stage; label: string }[] = [
  { key: "decoding", label: "Extraindo o áudio" },
  { key: "transcribing", label: "Transcrevendo a fala" },
  { key: "finding", label: "Encontrando os melhores cortes" },
];

export function ProgressPanel({ stage, done, total }: { stage: Stage; done: number; total: number }) {
  const current = STEPS.findIndex((s) => s.key === stage);
  const pct = stage === "transcribing" && total ? Math.round((done / total) * 100) : null;

  return (
    <div className="rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-8">
      <div className="relative h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-primary transition-all duration-500"
          style={{ width: `${((current + (pct ?? 50) / 100) / STEPS.length) * 100}%` }}
        />
      </div>
      <ol className="mt-6 space-y-4">
        {STEPS.map((s, i) => {
          const state = i < current ? "done" : i === current ? "active" : "todo";
          return (
            <li key={s.key} className="flex items-center gap-3">
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-full border",
                  state === "done" && "border-primary bg-primary text-primary-foreground",
                  state === "active" && "border-primary text-primary",
                  state === "todo" && "border-border text-muted-foreground",
                )}
              >
                {state === "done" ? (
                  <Check className="size-4" />
                ) : state === "active" ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <span className="font-mono text-xs">{i + 1}</span>
                )}
              </span>
              <span className={cn("font-medium", state === "todo" && "text-muted-foreground")}>{s.label}</span>
              {state === "active" && pct !== null && (
                <span className="ml-auto font-mono text-xs text-primary">
                  {done}/{total}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-6 text-xs text-muted-foreground">Mantenha esta aba aberta. Vídeos longos levam alguns minutos.</p>
    </div>
  );
}
