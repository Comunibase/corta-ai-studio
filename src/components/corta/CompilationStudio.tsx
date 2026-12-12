import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Crown,
  Download,
  Film,
  FolderOpen,
  GripVertical,
  Pause,
  Play,
  Save,
  Scissors,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  COMPILATION_FORMATS,
  COMPILATION_TRANSITIONS,
  applyTransitionToAll,
  clipsToSegments,
  createCompilationProject,
  formatCompilationDuration,
  formatDimensions,
  moveSegment,
  removeSegment,
  reorderSegment,
  segmentDuration,
  selectSegmentsForTarget,
  suggestSegmentOrder,
  totalDuration,
  validateCompilationUpload,
  type CompilationFormat,
  type CompilationMode,
  type CompilationOrder,
  type CompilationProject,
  type CompilationTransition,
} from "@/lib/compilation";
import {
  createCompilationPlayer,
  exportCompilation,
  measureSegmentGains,
  probeVideoFile,
  type CompilationPlayer,
  type CompilationSourceFile,
} from "@/lib/compilation-export";
import {
  deleteCompilation,
  listCompilations,
  loadCompilation,
  saveCompilation,
} from "@/lib/compilation-storage";
import type { Clip } from "@/lib/clips";
import type { LocalProject } from "@/lib/local-projects";

export interface CompilationStudioProps {
  isDark: boolean;
  savedProjects: LocalProject[];
  currentFile: File | null;
  currentClips: Clip[];
  currentName: string;
}

const TARGETS: { label: string; value: number | null }[] = [
  { label: "1 min", value: 60 },
  { label: "3 min", value: 180 },
  { label: "5 min", value: 300 },
  { label: "10 min", value: 600 },
  { label: "Livre", value: null },
];

let uidCounter = 0;
function uid(prefix: string): string {
  uidCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${uidCounter}`;
}

export function CompilationStudio({
  isDark,
  savedProjects,
  currentFile,
  currentClips,
  currentName,
}: CompilationStudioProps) {
  const [project, setProject] = useState<CompilationProject>(() =>
    createCompilationProject({ mode: "ready-cuts" }),
  );
  const [sources, setSources] = useState<CompilationSourceFile[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [selectedLongId, setSelectedLongId] = useState<string>("atual");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportElapsed, setExportElapsed] = useState(0);
  const [resolution, setResolution] = useState<720 | 1080>(720);
  const [savedCompilations, setSavedCompilations] = useState<CompilationProject[]>([]);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<CompilationPlayer | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const total = useMemo(
    () => totalDuration(project.segments, project.transitionDuration),
    [project.segments, project.transitionDuration],
  );
  const hasCaptions = project.segments.some((segment) => segment.captions.length > 0);
  const longOptions = useMemo(() => {
    const options: {
      id: string;
      label: string;
      clips: Clip[];
      file: Blob | null;
      fileName: string;
    }[] = [];
    if (currentFile && currentClips.length > 0) {
      options.push({
        id: "atual",
        label: `Projeto aberto agora — ${currentName || currentFile.name} (${currentClips.length} cortes da IA)`,
        clips: currentClips,
        file: currentFile,
        fileName: currentFile.name,
      });
    }
    for (const saved of savedProjects) {
      if (saved.file && saved.clips.length > 0) {
        options.push({
          id: saved.id,
          label: `${saved.name} (${saved.clips.length} cortes da IA)`,
          clips: saved.clips,
          file: saved.file,
          fileName: saved.fileName,
        });
      }
    }
    return options;
  }, [currentFile, currentClips, currentName, savedProjects]);

  const refreshSaved = useCallback(async () => {
    try {
      setSavedCompilations(await listCompilations());
    } catch {
      // Biblioteca local indisponível: o compilado continua utilizável.
    }
  }, []);

  useEffect(() => {
    void refreshSaved();
  }, [refreshSaved]);

  const stopPreview = useCallback(() => {
    playerRef.current?.dispose();
    playerRef.current = null;
    setPlaying(false);
    setElapsed(0);
  }, []);

  // Qualquer mudança na sequência invalida a prévia anterior.
  const sequenceKey = useMemo(
    () =>
      JSON.stringify([
        project.segments,
        project.format,
        project.transitionDuration,
        project.hookText,
        project.showCaptions,
        project.normalizeVolume,
      ]),
    [project],
  );
  const firstSequenceRef = useRef(true);
  useEffect(() => {
    if (firstSequenceRef.current) {
      firstSequenceRef.current = false;
      return;
    }
    stopPreview();
  }, [sequenceKey, stopPreview]);

  useEffect(() => () => playerRef.current?.dispose(), []);

  const patchProject = (patch: Partial<CompilationProject>): void => {
    setProject((current) => ({ ...current, ...patch, updatedAt: Date.now() }));
  };

  const switchMode = (mode: CompilationMode): void => {
    setError(null);
    setMessage(null);
    patchProject({ mode });
  };

  const buildFromLongVideo = async (): Promise<void> => {
    const option = longOptions.find((item) => item.id === selectedLongId) ?? longOptions[0];
    if (!option || !option.file) {
      setError(
        "Nenhum projeto processado com cortes da IA foi encontrado. Processe um vídeo longo primeiro ou use os seus cortes prontos.",
      );
      return;
    }
    setBusy("Montando a sequência com os melhores trechos…");
    setError(null);
    try {
      const sourceId = uid("fonte");
      const all = clipsToSegments(option.clips, sourceId, project.transition);
      const selected = selectSegmentsForTarget(
        all,
        project.targetDuration,
        project.order,
        project.transitionDuration,
      );
      const probed = await probeVideoFile(option.file).catch(() => null);
      setSources([{ id: sourceId, blob: option.file }]);
      setThumbnails(probed?.thumbnail ? { [selected[0]?.id ?? ""]: probed.thumbnail } : {});
      patchProject({
        mode: "long-video",
        segments: selected,
        sources: [
          {
            id: sourceId,
            name: option.fileName,
            size: option.file.size,
            type: option.file.type || "video/mp4",
            duration: probed?.duration ?? 0,
          },
        ],
      });
      setMessage(
        `Sequência montada com ${selected.length} trecho(s) dos ${all.length} cortes da IA, total de ${formatCompilationDuration(totalDuration(selected, project.transitionDuration))}.`,
      );
    } finally {
      setBusy(null);
    }
  };

  const addFiles = async (files: File[]): Promise<void> => {
    if (files.length === 0) return;
    setBusy(`Lendo ${files.length} arquivo(s)…`);
    setError(null);
    const rejected: string[] = [];
    const newSources: CompilationSourceFile[] = [];
    const newSegments: CompilationProject["segments"] = [];
    const newThumbnails: Record<string, string> = {};
    const newMeta: CompilationProject["sources"] = [];
    for (const file of files) {
      const earlyError = validateCompilationUpload(file);
      if (earlyError) {
        rejected.push(earlyError);
        continue;
      }
      try {
        const probed = await probeVideoFile(file);
        const durationError = validateCompilationUpload({
          ...file,
          name: file.name,
          size: file.size,
          type: file.type,
          duration: probed.duration,
        });
        if (durationError) {
          rejected.push(durationError);
          continue;
        }
        const sourceId = uid("fonte");
        const segmentId = uid("trecho");
        newSources.push({ id: sourceId, blob: file });
        newSegments.push({
          id: segmentId,
          sourceId,
          title: file.name.replace(/\.[^.]+$/, ""),
          start: 0,
          end: probed.duration,
          score: null,
          transition: project.transition,
          gain: 1,
          captions: [],
        });
        newMeta.push({
          id: sourceId,
          name: file.name,
          size: file.size,
          type: file.type,
          duration: probed.duration,
        });
        if (probed.thumbnail) newThumbnails[segmentId] = probed.thumbnail;
      } catch {
        rejected.push(`Não consegui ler "${file.name}".`);
      }
    }
    if (newSegments.length > 0) {
      setSources((current) => [...current, ...newSources]);
      setThumbnails((current) => ({ ...current, ...newThumbnails }));
      setProject((current) => ({
        ...current,
        mode: "ready-cuts",
        segments: [...current.segments, ...newSegments],
        sources: [...current.sources, ...newMeta],
        updatedAt: Date.now(),
      }));
      setMessage(`${newSegments.length} corte(s) adicionado(s) ao compilado.`);
    }
    if (rejected.length > 0) setError(rejected.join(" "));
    setBusy(null);
  };

  const suggestOrder = (): void => {
    const suggestion = suggestSegmentOrder(project.segments);
    patchProject({ segments: suggestion.segments });
    setMessage(
      suggestion.basis === "score"
        ? "Ordem sugerida pela nota da IA: trechos mais fortes primeiro."
        : "Estes cortes não têm nota da IA, então mantive a ordem de envio. Reordene manualmente como quiser.",
    );
  };

  const togglePreview = async (): Promise<void> => {
    if (project.segments.length === 0) return;
    if (playing) {
      playerRef.current?.pause();
      setPlaying(false);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!playerRef.current) {
      const dims = formatDimensions(project.format, 720);
      canvas.width = dims.width;
      canvas.height = dims.height;
      playerRef.current = createCompilationPlayer({
        canvas,
        project,
        sources,
        audible: true,
        onProgress: (value) => setElapsed(value),
        onEnded: () => {
          setPlaying(false);
          playerRef.current?.dispose();
          playerRef.current = null;
        },
        onError: (text) => setError(text),
      });
    }
    setError(null);
    setPlaying(true);
    await playerRef.current.play();
  };

  const runExport = async (): Promise<void> => {
    if (project.segments.length === 0 || exporting) return;
    stopPreview();
    setExporting(true);
    setExportElapsed(0);
    setError(null);
    setMessage(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      let exportProject = project;
      if (project.normalizeVolume && project.segments.some((segment) => segment.gain === 1)) {
        setBusy("Medindo o volume de cada trecho para igualar…");
        const measured = await measureSegmentGains(project.segments, sources);
        exportProject = { ...project, segments: measured };
        setProject(exportProject);
        setBusy(null);
      }
      const result = await exportCompilation({
        project: exportProject,
        sources,
        resolution,
        signal: controller.signal,
        onProgress: (value) => setExportElapsed(value),
      });
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.fileName;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage(
        `Compilado exportado: ${result.fileName} (${(result.blob.size / 1024 / 1024).toFixed(1)} MB).`,
      );
    } catch (exportError) {
      setError(
        exportError instanceof Error ? exportError.message : "Não consegui exportar o compilado.",
      );
    } finally {
      setExporting(false);
      setBusy(null);
      abortRef.current = null;
    }
  };

  const saveCurrent = async (): Promise<void> => {
    if (project.segments.length === 0) return;
    setBusy("Salvando o compilado neste navegador…");
    setError(null);
    try {
      await saveCompilation(project, sources);
      await refreshSaved();
      setMessage("Compilado salvo localmente. Você pode reabrir quando quiser, sem link externo.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Não consegui salvar o compilado.");
    } finally {
      setBusy(null);
    }
  };

  const openSaved = async (id: string): Promise<void> => {
    setBusy("Abrindo compilado salvo…");
    setError(null);
    try {
      const stored = await loadCompilation(id);
      if (!stored) {
        setError("Este compilado salvo não foi encontrado ou está incompleto.");
        return;
      }
      stopPreview();
      setProject(stored.project);
      setSources(stored.sources);
      const thumbs: Record<string, string> = {};
      for (const segment of stored.project.segments) {
        const source = stored.sources.find((item) => item.id === segment.sourceId);
        if (!source || thumbs[segment.id]) continue;
        const probed = await probeVideoFile(source.blob).catch(() => null);
        if (probed?.thumbnail) thumbs[segment.id] = probed.thumbnail;
      }
      setThumbnails(thumbs);
      setMessage(
        `Compilado "${stored.project.name}" reaberto com ${stored.project.segments.length} trecho(s).`,
      );
    } finally {
      setBusy(null);
    }
  };

  const card = isDark ? "border-white/10 bg-white/[0.04]" : "border-violet-200 bg-white";
  const muted = isDark ? "text-white/60" : "text-slate-600";
  const inputClass = `w-full rounded-xl border px-3 py-2 text-sm outline-none focus:border-violet-400 ${isDark ? "border-white/15 bg-white/5 text-white" : "border-violet-200 bg-white text-slate-900"}`;
  const chip = (active: boolean): string =>
    `rounded-full border px-3 py-1.5 text-sm font-medium transition ${active ? "border-violet-500 bg-violet-600 text-white" : isDark ? "border-white/15 text-white/80 hover:border-violet-400" : "border-violet-200 text-slate-700 hover:border-violet-400"}`;

  return (
    <section className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-amber-400 to-violet-600 px-3 py-1 text-xs font-bold uppercase tracking-wide text-white">
          <Crown className="h-3.5 w-3.5" /> Premium
        </span>
        <h1 className="text-3xl font-extrabold tracking-tight">Compilado inteligente</h1>
      </div>
      <p className={`mt-2 max-w-3xl text-sm leading-relaxed ${muted}`}>
        Ferramenta Premium do Corta AI: junte os melhores momentos num vídeo maior, com transições
        profissionais, volume igualado e um único formato de saída. Nesta fase o recurso está
        liberado para uso — sem cobrança nem bloqueio.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => switchMode("long-video")}
          className={`rounded-3xl border p-5 text-left transition ${project.mode === "long-video" ? "border-violet-500 bg-violet-600/10" : card}`}
        >
          <Clapperboard className="h-7 w-7 text-violet-500" />
          <span className="mt-3 block text-lg font-bold">De um vídeo longo</span>
          <span className={`mt-1 block text-sm ${muted}`}>
            A IA já escolheu os melhores momentos (piadas e comentários relevantes). Monte a
            sequência cortando as partes não usáveis, com transição entre os trechos.
          </span>
        </button>
        <button
          type="button"
          onClick={() => switchMode("ready-cuts")}
          className={`rounded-3xl border p-5 text-left transition ${project.mode === "ready-cuts" ? "border-violet-500 bg-violet-600/10" : card}`}
        >
          <Scissors className="h-7 w-7 text-violet-500" />
          <span className="mt-3 block text-lg font-bold">Dos meus cortes</span>
          <span className={`mt-1 block text-sm ${muted}`}>
            Suba vários cortes já prontos de uma vez (ex.: 30–60s de vários comediantes) e junte
            tudo como um editor profissional, num vídeo maior.
          </span>
        </button>
      </div>

      {error && (
        <p
          role="alert"
          className="mt-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200"
        >
          {error}
        </p>
      )}
      {message && (
        <p className="mt-4 rounded-2xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200">
          {message}
        </p>
      )}
      {busy && <p className={`mt-4 text-sm font-medium ${muted}`}>{busy}</p>}

      {project.mode === "long-video" ? (
        <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
          <h2 className="text-base font-bold">1. Escolha o vídeo já processado</h2>
          {longOptions.length === 0 ? (
            <p className={`mt-2 text-sm ${muted}`}>
              Ainda não há projeto com cortes da IA neste navegador. Processe um vídeo longo na tela
              inicial (a IA escolhe os melhores momentos) e volte aqui — ou use a entrada "Dos meus
              cortes".
            </p>
          ) : (
            <>
              <select
                aria-label="Projeto processado"
                className={`${inputClass} mt-3`}
                value={
                  longOptions.some((item) => item.id === selectedLongId)
                    ? selectedLongId
                    : longOptions[0]?.id
                }
                onChange={(event) => setSelectedLongId(event.target.value)}
              >
                {longOptions.map((option) => (
                  <option key={option.id} value={option.id}>
                    {option.label}
                  </option>
                ))}
              </select>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <span className={`text-sm font-medium ${muted}`}>Duração alvo:</span>
                {TARGETS.map((target) => (
                  <button
                    key={target.label}
                    type="button"
                    className={chip(project.targetDuration === target.value)}
                    onClick={() => patchProject({ targetDuration: target.value })}
                  >
                    {target.label}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className={`text-sm font-medium ${muted}`}>Ordem dos trechos:</span>
                <button
                  type="button"
                  className={chip(project.order === "score")}
                  onClick={() => patchProject({ order: "score" as CompilationOrder })}
                >
                  Mais fortes primeiro (nota da IA)
                </button>
                <button
                  type="button"
                  className={chip(project.order === "original")}
                  onClick={() => patchProject({ order: "original" as CompilationOrder })}
                >
                  Ordem original do vídeo
                </button>
              </div>
              <button
                type="button"
                onClick={() => void buildFromLongVideo()}
                disabled={busy !== null}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-500 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" /> Montar sequência com os melhores trechos
              </button>
            </>
          )}
        </div>
      ) : (
        <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
          <h2 className="text-base font-bold">1. Suba os seus cortes prontos</h2>
          <p className={`mt-1 text-sm ${muted}`}>
            Um por um ou vários de uma vez. Limite atual: 600 MB e 30 minutos por arquivo.
          </p>
          <div
            className="mt-4 rounded-2xl border-2 border-dashed border-violet-400/60 px-4 py-8 text-center"
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              void addFiles(Array.from(event.dataTransfer.files));
            }}
          >
            <Upload className="mx-auto h-8 w-8 text-violet-500" />
            <p className={`mt-2 text-sm ${muted}`}>Arraste os vídeos para cá ou</p>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={busy !== null}
              className="mt-3 inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-500 disabled:opacity-50"
            >
              <Film className="h-4 w-4" /> Escolher cortes
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              multiple
              className="hidden"
              aria-label="Enviar cortes prontos"
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
          </div>
          {project.segments.length > 1 && (
            <button
              type="button"
              onClick={suggestOrder}
              className="mt-4 inline-flex items-center gap-2 rounded-full border border-violet-400 px-4 py-2 text-sm font-semibold text-violet-600 transition hover:bg-violet-600 hover:text-white dark:text-violet-300"
            >
              <Sparkles className="h-4 w-4" /> Sugerir ordem
            </button>
          )}
        </div>
      )}

      <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">2. Sequência do compilado</h2>
          <span className={`text-sm font-semibold ${muted}`}>
            {project.segments.length} trecho(s) · duração total {formatCompilationDuration(total)}
          </span>
        </div>
        {project.segments.length === 0 ? (
          <p className={`mt-3 text-sm ${muted}`}>
            Nenhum trecho ainda. Monte a sequência a partir de um vídeo longo ou suba os seus cortes
            prontos.
          </p>
        ) : (
          <ol className="mt-4 space-y-2">
            {project.segments.map((segment, index) => (
              <li
                key={segment.id}
                draggable
                onDragStart={() => setDragIndex(index)}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (dragIndex !== null)
                    patchProject({ segments: reorderSegment(project.segments, dragIndex, index) });
                  setDragIndex(null);
                }}
                className={`flex items-center gap-3 rounded-2xl border px-3 py-2 ${isDark ? "border-white/10 bg-white/[0.03]" : "border-violet-100 bg-violet-50/50"}`}
              >
                <GripVertical className={`h-4 w-4 shrink-0 cursor-grab ${muted}`} />
                {thumbnails[segment.id] ? (
                  <img
                    src={thumbnails[segment.id]}
                    alt=""
                    className="h-12 w-16 shrink-0 rounded-lg object-cover"
                  />
                ) : (
                  <span className="flex h-12 w-16 shrink-0 items-center justify-center rounded-lg bg-violet-600/15">
                    <Film className="h-5 w-5 text-violet-500" />
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {index + 1}. {segment.title}
                  </span>
                  <span className={`block text-xs ${muted}`}>
                    {formatCompilationDuration(segmentDuration(segment))}
                    {segment.score !== null ? ` · nota da IA ${Math.round(segment.score)}` : ""}
                    {index > 0
                      ? ` · entrada: ${COMPILATION_TRANSITIONS.find((item) => item.value === segment.transition)?.label ?? segment.transition}`
                      : ""}
                  </span>
                </span>
                <button
                  type="button"
                  aria-label={`Subir trecho ${index + 1}`}
                  disabled={index === 0}
                  onClick={() =>
                    patchProject({ segments: moveSegment(project.segments, segment.id, -1) })
                  }
                  className="rounded-full p-1.5 transition hover:bg-violet-600/15 disabled:opacity-30"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Descer trecho ${index + 1}`}
                  disabled={index === project.segments.length - 1}
                  onClick={() =>
                    patchProject({ segments: moveSegment(project.segments, segment.id, 1) })
                  }
                  className="rounded-full p-1.5 transition hover:bg-violet-600/15 disabled:opacity-30"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Remover trecho ${index + 1}`}
                  onClick={() =>
                    patchProject({ segments: removeSegment(project.segments, segment.id) })
                  }
                  className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ol>
        )}
      </div>

      <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
        <h2 className="text-base font-bold">3. Acabamento profissional</h2>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div>
            <p className={`text-sm font-medium ${muted}`}>Transição entre trechos</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {COMPILATION_TRANSITIONS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  title={item.hint}
                  className={chip(project.transition === item.value)}
                  onClick={() =>
                    patchProject({
                      transition: item.value as CompilationTransition,
                      segments: applyTransitionToAll(project.segments, item.value),
                    })
                  }
                >
                  {item.label}
                </button>
              ))}
            </div>
            <label className={`mt-4 block text-sm font-medium ${muted}`}>
              Duração da transição: {project.transitionDuration.toFixed(1).replace(".", ",")}s
              <input
                type="range"
                min={0.2}
                max={1.2}
                step={0.1}
                value={project.transitionDuration}
                onChange={(event) =>
                  patchProject({ transitionDuration: Number(event.target.value) })
                }
                className="mt-1 w-full accent-violet-600"
              />
            </label>
            <p className={`mt-4 text-sm font-medium ${muted}`}>
              Formato de saída (fundo desfocado quando o trecho não preenche)
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {COMPILATION_FORMATS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  className={chip(project.format === item.value)}
                  onClick={() => patchProject({ format: item.value as CompilationFormat })}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-3">
            <label className={`block text-sm font-medium ${muted}`}>
              Nome do compilado
              <input
                className={`${inputClass} mt-1`}
                value={project.name}
                maxLength={80}
                onChange={(event) => patchProject({ name: event.target.value })}
              />
            </label>
            <label className={`block text-sm font-medium ${muted}`}>
              Gancho de texto no começo (opcional)
              <input
                className={`${inputClass} mt-1`}
                value={project.hookText}
                maxLength={120}
                placeholder="Ex.: Os melhores momentos do show!"
                onChange={(event) => patchProject({ hookText: event.target.value })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={project.normalizeVolume}
                onChange={(event) => patchProject({ normalizeVolume: event.target.checked })}
                className="h-4 w-4 accent-violet-600"
              />
              Igualar o volume entre os trechos
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={project.showCaptions}
                disabled={!hasCaptions}
                onChange={(event) => patchProject({ showCaptions: event.target.checked })}
                className="h-4 w-4 accent-violet-600"
              />
              Mostrar legendas{" "}
              {hasCaptions ? "(transcrição disponível)" : "(sem transcrição nestes trechos)"}
            </label>
            <label className={`block text-sm font-medium ${muted}`}>
              Qualidade do export
              <select
                className={`${inputClass} mt-1`}
                value={resolution}
                onChange={(event) => setResolution(Number(event.target.value) as 720 | 1080)}
              >
                <option value={720}>720p (arquivo menor, recomendado p/ compilado longo)</option>
                <option value={1080}>1080p (máxima qualidade)</option>
              </select>
            </label>
          </div>
        </div>
      </div>

      <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
        <h2 className="text-base font-bold">4. Prévia e exportação</h2>
        <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,420px)_1fr]">
          <div>
            <div
              className="overflow-hidden rounded-2xl bg-black"
              style={{ aspectRatio: project.format.replace(":", " / ") }}
            >
              <canvas ref={canvasRef} className="h-full w-full" aria-label="Prévia do compilado" />
            </div>
            <div className="mt-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => void togglePreview()}
                disabled={project.segments.length === 0 || exporting}
                className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-violet-500 disabled:opacity-50"
              >
                {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                {playing ? "Pausar prévia" : "Reproduzir prévia"}
              </button>
              <span className={`text-sm font-medium ${muted}`}>
                {formatCompilationDuration(elapsed)} / {formatCompilationDuration(total)}
              </span>
            </div>
          </div>
          <div>
            <p className={`text-sm leading-relaxed ${muted}`}>
              A prévia toca a sequência com as transições escolhidas. A exportação grava em tempo
              real neste navegador: um compilado de {formatCompilationDuration(total)} leva cerca de{" "}
              {formatCompilationDuration(total)} exportando. Mantenha esta aba aberta e visível
              durante a gravação.
            </p>
            {exporting && (
              <div className="mt-4">
                <div className="h-2.5 overflow-hidden rounded-full bg-violet-600/15">
                  <div
                    className="h-full rounded-full bg-violet-600 transition-all"
                    style={{
                      width: `${total > 0 ? Math.min(100, (exportElapsed / total) * 100) : 0}%`,
                    }}
                  />
                </div>
                <p className={`mt-2 text-sm font-medium ${muted}`}>
                  Exportando… {formatCompilationDuration(exportElapsed)} de{" "}
                  {formatCompilationDuration(total)}
                </p>
              </div>
            )}
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void runExport()}
                disabled={project.segments.length === 0 || exporting || busy !== null}
                className="inline-flex items-center gap-2 rounded-full bg-violet-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-violet-500 disabled:opacity-50"
              >
                <Download className="h-4 w-4" /> Exportar vídeo único
              </button>
              {exporting && (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="rounded-full border border-red-400 px-5 py-2.5 text-sm font-bold text-red-600 transition hover:bg-red-500 hover:text-white"
                >
                  Cancelar exportação
                </button>
              )}
              <button
                type="button"
                onClick={() => void saveCurrent()}
                disabled={project.segments.length === 0 || busy !== null || exporting}
                className="inline-flex items-center gap-2 rounded-full border border-violet-400 px-5 py-2.5 text-sm font-bold text-violet-600 transition hover:bg-violet-600 hover:text-white disabled:opacity-50 dark:text-violet-300"
              >
                <Save className="h-4 w-4" /> Salvar compilado local
              </button>
            </div>
          </div>
        </div>
      </div>

      {savedCompilations.length > 0 && (
        <div className={`mt-6 rounded-3xl border p-5 ${card}`}>
          <h2 className="text-base font-bold">Compilados salvos neste navegador</h2>
          <ul className="mt-3 space-y-2">
            {savedCompilations.map((saved) => (
              <li
                key={saved.id}
                className={`flex flex-wrap items-center gap-3 rounded-2xl border px-3 py-2 ${isDark ? "border-white/10" : "border-violet-100"}`}
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{saved.name}</span>
                  <span className={`block text-xs ${muted}`}>
                    {saved.segments.length} trecho(s) ·{" "}
                    {formatCompilationDuration(
                      totalDuration(saved.segments, saved.transitionDuration),
                    )}{" "}
                    · {saved.format}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void openSaved(saved.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-violet-400 px-3 py-1.5 text-sm font-semibold text-violet-600 transition hover:bg-violet-600 hover:text-white dark:text-violet-300"
                >
                  <FolderOpen className="h-4 w-4" /> Reabrir
                </button>
                <button
                  type="button"
                  aria-label={`Excluir compilado ${saved.name}`}
                  onClick={() => void deleteCompilation(saved.id).then(refreshSaved)}
                  className="rounded-full p-1.5 text-red-500 transition hover:bg-red-500/10"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
