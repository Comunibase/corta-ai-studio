import { useEffect, useRef, useState } from "react";
import { Check, Clock3, Film, Loader2, X } from "lucide-react";

import { cn } from "@/lib/utils";

export type Stage = "decoding" | "transcribing" | "finding";

const STEPS: { key: Stage; label: string }[] = [
  { key: "decoding", label: "Extraindo o áudio" },
  { key: "transcribing", label: "Transcrevendo a fala" },
  { key: "finding", label: "Encontrando os melhores cortes" },
];

function formatClock(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// Passo 48: progresso honesto. Sem estimativa de tempo restante inventada
// (a antiga recuava proporcionalmente ao decorrido e escondia um
// travamento): mostramos a etapa real, o tempo decorrido total e o tempo
// nesta etapa. A barra só avança com etapas concluídas e com a fração
// real de blocos transcritos.
export function porcentagemAnalise(stage: Stage, done: number, total: number): number {
  const current = STEPS.findIndex((s) => s.key === stage);
  const fracaoTranscricao =
    stage === "transcribing" && total > 0 ? Math.min(1, Math.max(0, done / total)) : 0;
  return Math.round(((Math.max(0, current) + fracaoTranscricao) / STEPS.length) * 100);
}

export function ProgressPanel({
  stage,
  done,
  total,
  detail,
  onCancel,
}: {
  stage: Stage;
  done: number;
  total: number;
  detail?: string | undefined;
  onCancel?: (() => void) | undefined;
}) {
  const current = STEPS.findIndex((s) => s.key === stage);
  const pct = stage === "transcribing" && total ? Math.round((done / total) * 100) : null;
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [stageSeconds, setStageSeconds] = useState(0);
  const stageStartedAtRef = useRef(Date.now());

  useEffect(() => {
    stageStartedAtRef.current = Date.now();
    setStageSeconds(0);
  }, [stage]);

  useEffect(() => {
    const startedAt = Date.now();
    const timer = window.setInterval(() => {
      setElapsedSeconds(Math.floor((Date.now() - startedAt) / 1000));
      setStageSeconds(Math.floor((Date.now() - stageStartedAtRef.current) / 1000));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const barWidth = porcentagemAnalise(stage, done, total);
  const currentStep = STEPS[current];
  const slowFinding = stage === "finding" && stageSeconds >= 90;

  return (
    <div className="rounded-3xl border border-border bg-surface p-6 shadow-card sm:p-8">
      <div className="flex items-start gap-4">
        <div className="gradient-highlight relative flex aspect-video w-28 shrink-0 items-center justify-center overflow-hidden rounded-xl">
          <Film className="size-7 text-white/85" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-sm font-semibold">
              {currentStep ? currentStep.label : "Processando vídeo"}
            </p>
            <span className="text-lg font-bold tabular-nums">{barWidth}%</span>
          </div>
          <p className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-xs text-muted-foreground">
            <Clock3 className="size-3.5" />
            <span>
              Etapa {Math.max(1, current + 1)} de {STEPS.length}
            </span>
            <span aria-hidden>·</span>
            <span>Decorrido {formatClock(elapsedSeconds)}</span>
            <span aria-hidden>·</span>
            <span>nesta etapa {formatClock(stageSeconds)}</span>
          </p>
          {detail ? <p className="mt-2 text-xs text-muted-foreground">{detail}</p> : null}
          {slowFinding && !detail ? (
            <p className="mt-2 text-xs text-muted-foreground">
              a IA está demorando mais que o normal, tentando outro caminho...
            </p>
          ) : null}
        </div>
      </div>
      <div
        className="relative mt-6 h-2.5 overflow-hidden rounded-full bg-muted"
        role="progressbar"
        aria-label="Progresso da análise"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={barWidth}
      >
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#C026D3] transition-all duration-500",
            stage === "finding" && "animate-pulse",
          )}
          style={{ width: `${Math.max(barWidth, 4)}%` }}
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
              <span className={cn("font-medium", state === "todo" && "text-muted-foreground")}>
                {s.label}
              </span>
              {state === "active" && pct !== null && (
                <span className="ml-auto font-mono text-xs text-primary">
                  {Math.round(barWidth)}% · {done}/{total} blocos
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="mt-6 text-xs text-muted-foreground">
        Mantenha esta aba aberta. Vídeos longos levam alguns minutos. A porcentagem avança pelas
        etapas concluídas e pelos blocos transcritos — ela não é uma estimativa de tempo.
      </p>
      {onCancel ? (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-full border border-border px-4 py-2 text-sm font-medium transition hover:bg-muted"
          >
            <X className="size-4" />
            Cancelar análise
          </button>
          <span className="text-xs text-muted-foreground">
            Seu progresso fica salvo para retomar depois.
          </span>
        </div>
      ) : null}
    </div>
  );
}
