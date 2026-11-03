import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Scissors, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { ClipCard } from "@/components/corta/ClipCard";
import { ClipStudio } from "@/components/corta/ClipStudio";
import { ProgressPanel, type Stage } from "@/components/corta/ProgressPanel";
import { MAX_FILE_MB, UploadDrop } from "@/components/corta/UploadDrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findClips } from "@/lib/clips.functions";
import { timeWords, type Clip, type Segment } from "@/lib/clips";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "CortaAI — cortes virais do seu vídeo com IA" },
      {
        name: "description",
        content: "Envie um vídeo longo e a IA encontra os melhores momentos e exporta cortes verticais com legendas.",
      },
      { property: "og:title", content: "CortaAI — cortes virais do seu vídeo com IA" },
      {
        property: "og:description",
        content: "Transforme podcasts, aulas e lives em cortes verticais para Reels, TikTok e Shorts.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

type Phase =
  | { kind: "idle" }
  | { kind: "processing"; stage: Stage; done: number; total: number }
  | { kind: "results" };

const MAX_SECONDS = 30 * 60;

function getDuration(src: string) {
  return new Promise<number>((resolve, reject) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => resolve(v.duration);
    v.onerror = () => reject(new Error("Não consegui abrir este vídeo."));
    v.src = src;
  });
}

function Index() {
  const runFindClips = useServerFn(findClips);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [goal, setGoal] = useState("");
  const [duration, setDuration] = useState(0);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const words = useMemo(() => timeWords(segments), [segments]);
  const active = clips.find((c) => c.id === activeId) ?? clips[0];

  const reset = () => {
    abort.current?.abort();
    setPhase({ kind: "idle" });
    setSrc(null);
    setClips([]);
    setSegments([]);
    setActiveId(null);
  };

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("video/") && !file.type.startsWith("audio/")) {
      toast.error("Escolha um arquivo de vídeo.");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      toast.error(`O arquivo passa de ${MAX_FILE_MB} MB.`);
      return;
    }
    const url = URL.createObjectURL(file);
    let dur = 0;
    try {
      dur = await getDuration(url);
    } catch (e) {
      URL.revokeObjectURL(url);
      toast.error((e as Error).message);
      return;
    }
    if (dur > MAX_SECONDS) {
      URL.revokeObjectURL(url);
      toast.error("Vídeos de até 30 minutos, por enquanto.");
      return;
    }

    setSrc(url);
    setFileName(file.name);
    setDuration(dur);
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ kind: "processing", stage: "decoding", done: 0, total: 1 });

    try {
      const { transcribeVideo } = await import("@/lib/transcribe-client");
      const segs = await transcribeVideo(
        file,
        (p) => setPhase({ kind: "processing", stage: p.phase, done: p.done, total: p.total }),
        controller.signal,
      );
      setSegments(segs);
      setPhase({ kind: "processing", stage: "finding", done: 0, total: 1 });
      const res = await runFindClips({ data: { duration: dur, segments: segs, goal: goal.trim() || undefined } });
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(res.message);
      setClips(res.clips);
      setActiveId(res.clips[0]?.id ?? null);
      setPhase({ kind: "results" });
    } catch (e) {
      if ((e as Error).name === "AbortError" || controller.signal.aborted) return;
      toast.error((e as Error).message || "Algo deu errado.");
      setPhase({ kind: "idle" });
      setSrc(null);
    }
  };

  return (
    <div className="bg-grain min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-5">
        <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Scissors className="size-5 -rotate-45" />
        </div>
        <span className="font-display text-xl font-extrabold tracking-tight">
          Corta<span className="text-primary">AI</span>
        </span>
        {phase.kind !== "idle" && (
          <Button variant="pill" size="sm" className="ml-auto" onClick={reset}>
            <ArrowLeft /> Novo vídeo
          </Button>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20">
        {phase.kind === "idle" && (
          <section className="mx-auto max-w-2xl pt-6 sm:pt-14">
            <p className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.2em] text-cut">
              <span className="size-1.5 rounded-full bg-cut" /> Sala de corte com IA
            </p>
            <h1 className="mt-4 text-5xl font-extrabold leading-[0.95] sm:text-7xl">
              Do vídeo longo ao <span className="text-signal">corte viral</span>.
            </h1>
            <p className="mt-5 max-w-lg text-base text-muted-foreground sm:text-lg">
              A IA assiste por você, encontra os momentos com mais gancho e entrega cortes verticais com legenda,
              prontos para Reels, TikTok e Shorts.
            </p>
            <div className="mt-8">
              <label className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground" htmlFor="goal">
                Foco (opcional)
              </label>
              <Input
                id="goal"
                value={goal}
                maxLength={300}
                onChange={(e) => setGoal(e.target.value)}
                placeholder="Ex.: momentos engraçados, dicas práticas, frases polêmicas"
                className="mt-2 h-12 rounded-xl bg-surface"
              />
            </div>
            <div className="mt-5">
              <UploadDrop onFile={handleFile} />
            </div>
          </section>
        )}

        {phase.kind === "processing" && (
          <section className="mx-auto max-w-xl pt-8">
            <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{fileName}</p>
            <h1 className="mt-2 text-4xl font-extrabold">Cortando…</h1>
            <div className="mt-6">
              <ProgressPanel stage={phase.stage} done={phase.done} total={phase.total} />
            </div>
          </section>
        )}

        {phase.kind === "results" && src && active && (
          <section className="pt-4">
            <div className="flex flex-wrap items-end gap-2">
              <h1 className="text-3xl font-extrabold sm:text-4xl">
                <Sparkles className="mr-2 inline size-7 text-primary" />
                {clips.length} cortes encontrados
              </h1>
              <p className="w-full font-mono text-xs text-muted-foreground">{fileName}</p>
            </div>
            <div className="mt-6 grid gap-8 lg:grid-cols-[340px_1fr]">
              <div className="order-2 space-y-3 lg:order-1">
                {clips.map((c, i) => (
                  <ClipCard
                    key={c.id}
                    clip={c}
                    index={i}
                    active={c.id === active.id}
                    onSelect={() => {
                      setActiveId(c.id);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }}
                  />
                ))}
              </div>
              <div className="order-1 lg:order-2">
                <ClipStudio
                  src={src}
                  clip={active}
                  words={words}
                  duration={duration}
                  onChange={(next) => setClips((all) => all.map((c) => (c.id === active.id ? next : c)))}
                />
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
