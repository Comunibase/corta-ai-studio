import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft, ArrowRight, Clock3, Copy, Film, FolderOpen, LayoutDashboard, LockKeyhole, Pencil,
  LogIn, Scissors, Settings2, Sparkles, UploadCloud, WandSparkles, Save, Trash2, HardDrive,
} from "lucide-react";
import { toast } from "sonner";

import { ClipCard } from "@/components/corta/ClipCard";
import { ClipStudio } from "@/components/corta/ClipStudio";
import { ProgressPanel, type Stage } from "@/components/corta/ProgressPanel";
import { MAX_FILE_MB, UploadDrop } from "@/components/corta/UploadDrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findClips } from "@/lib/clips.functions";
import { timeWords, type Clip, type Segment } from "@/lib/clips";
import { parseYouTubeUrl } from "@/lib/youtube";
import { captureVideoFrames, type CapturedVideoFrame } from "@/lib/video-frames";
import { buildMultimodalAnalysisInput, type MultimodalAnalysisInput } from "@/lib/multimodal-input";
import { createLocalProjectId, deleteLocalProject, filterLocalProjects, listLocalProjects, renameLocalProject, saveLocalProject, type LocalProject } from "@/lib/local-projects";
import { deleteLocalJob, listLocalJobs, saveLocalJob, type LocalJob } from "@/lib/local-jobs";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Corta AI Studio — seu estúdio de cortes com IA" },
      { name: "description", content: "Transforme vídeos longos em cortes prontos para publicar." },
      { property: "og:title", content: "Corta AI Studio" },
      { property: "og:description", content: "Encontre os melhores momentos dos seus vídeos com inteligência artificial." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Index,
});

type Phase =
  | { kind: "idle" }
  | { kind: "processing"; stage: Stage; done: number; total: number }
  | { kind: "results" };

const MAX_SECONDS = 30 * 60;

function getDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    let settled = false;
    const timeout = window.setTimeout(() => finish(new Error("A leitura dos dados do vídeo demorou demais.")), 15_000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      const duration = video.duration;
      cleanup();
      if (error) reject(error);
      else resolve(duration);
    };
    const onLoaded = () => finish();
    const onError = () => finish(new Error("Não consegui abrir este vídeo."));

    video.preload = "metadata";
    video.addEventListener("loadedmetadata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = src;
  });
}

function Index() {
  const runFindClips = useServerFn(findClips);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [goal, setGoal] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showLoginPreview, setShowLoginPreview] = useState(false);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [visualFrames, setVisualFrames] = useState<CapturedVideoFrame[]>([]);
  const [multimodalInput, setMultimodalInput] = useState<MultimodalAnalysisInput | null>(null);
  const [visualCaptureProgress, setVisualCaptureProgress] = useState<{ done: number; total: number } | null>(null);
  const visualCaptureAbort = useRef<AbortController | null>(null);
  const [savedProjects, setSavedProjects] = useState<LocalProject[]>([]);\n  const [projectQuery, setProjectQuery] = useState("");
  const [savedJobs, setSavedJobs] = useState<LocalJob[]>([]);
  const currentProjectId = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const uploadAttempt = useRef(0);
  const pendingUploadUrl = useRef<string | null>(null);

  const refreshSavedJobs = async () => {
    try {
      setSavedJobs(await listLocalJobs());
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar as análises interrompidas.");
    }
  };

  const refreshSavedProjects = async () => {
    try {
      setSavedProjects(await listLocalProjects());
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar a biblioteca local.");
    }
  };

  useEffect(() => {
    void refreshSavedProjects();
    void refreshSavedJobs();
  }, []);

  const handleCaptureVisualFrames = async () => {
    if (!currentFile || !duration || visualCaptureProgress) return;
    const controller = new AbortController();
    visualCaptureAbort.current?.abort();
    visualCaptureAbort.current = controller;
    setVisualCaptureProgress({ done: 0, total: 60 });
    setVisualFrames([]);
    setMultimodalInput(null);
    try {
      const frames = await captureVideoFrames(currentFile, duration, {
        maxFrames: 60,
        maxWidth: 640,
        quality: 0.7,
        maxTotalBytes: 12 * 1024 * 1024,
        signal: controller.signal,
        onProgress: (done, total) => setVisualCaptureProgress({ done, total }),
      });
      if (controller.signal.aborted) return;
      const alignedInput = buildMultimodalAnalysisInput(duration, segments, frames);
      setVisualFrames(frames);
      setMultimodalInput(alignedInput);
      toast.success(`${frames.length} quadros capturados e sincronizados com a transcrição.`);
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error((error as Error).message || "Não foi possível capturar as imagens.");
    } finally {
      if (visualCaptureAbort.current === controller) visualCaptureAbort.current = null;
      setVisualCaptureProgress(null);
    }
  };

  const handleSaveProject = async () => {
    if (!currentFile || phase.kind !== "results" || !clips.length) return;
    const id = currentProjectId.current ?? createLocalProjectId();
    try {
      await saveLocalProject({
        id,
        name: fileName || currentFile.name,
        fileName: currentFile.name,
        file: currentFile,
        duration,
        goal,
        segments,
        clips,
        activeId,
        updatedAt: Date.now(),
      });
      currentProjectId.current = id;
      await refreshSavedProjects();
      toast.success("Projeto salvo neste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível salvar o projeto.");
    }
  };

  const handleSaveYouTubeProject = async () => {
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!parsed) return;
    const existing = savedProjects.find((project) => project.sourceType === "youtube" && project.sourceUrl && parseYouTubeUrl(project.sourceUrl)?.videoId === parsed.videoId);
    const id = existing?.id ?? createLocalProjectId();
    try {
      await saveLocalProject({
        id,
        name: `YouTube · ${parsed.videoId}`,
        fileName: `YouTube · ${parsed.videoId}`,
        sourceType: "youtube",
        sourceUrl: parsed.canonicalUrl,
        duration: 0,
        goal,
        segments: [],
        clips: [],
        activeId: null,
        updatedAt: Date.now(),
      });
      currentProjectId.current = id;
      await refreshSavedProjects();
      toast.success(existing ? "Link do YouTube atualizado na biblioteca." : "Link salvo na biblioteca deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível salvar o link.");
    }
  };

  const handleOpenProject = async (project: LocalProject) => {
    try {
      const isYouTubeProject = project.sourceType === "youtube" || Boolean(project.sourceUrl);
      if (!isYouTubeProject && !project.file) {
        throw new Error("O arquivo original não está disponível neste projeto.");
      }
      uploadAttempt.current += 1;
      abort.current?.abort();
      visualCaptureAbort.current?.abort();
      setVisualFrames([]);
      setMultimodalInput(null);
      if (pendingUploadUrl.current) {
        URL.revokeObjectURL(pendingUploadUrl.current);
        pendingUploadUrl.current = null;
      }
      if (isYouTubeProject) {
        setSrc(null);
        setCurrentFile(null);
        setFileName(project.fileName);
        setYoutubeUrl(project.sourceUrl ?? "");
        setGoal(project.goal);
        setDuration(0);
        setSegments([]);
        setClips([]);
        setActiveId(null);
        currentProjectId.current = project.id;
        setPhase({ kind: "idle" });
        toast.info("Link reaberto. A análise automática do YouTube ainda está em integração.");
        return;
      }
      if (!project.file) throw new Error("O arquivo original não está disponível neste projeto.");
      const restoredFile = new File([project.file], project.fileName, { type: project.file.type || "video/mp4" });
      const nextUrl = URL.createObjectURL(restoredFile);
      setSrc(nextUrl);
      setCurrentFile(restoredFile);
      setFileName(project.fileName);
      setDuration(project.duration);
      setGoal(project.goal);
      setSegments(project.segments);
      setClips(project.clips);
      setActiveId(project.activeId ?? project.clips[0]?.id ?? null);
      currentProjectId.current = project.id;
      setPhase({ kind: "results" });
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível reabrir este projeto.");
    }
  };

  const handleRenameProject = async (project: LocalProject) => {
    const requestedName = window.prompt("Novo nome do projeto:", project.name);
    if (requestedName === null || requestedName.trim() === project.name) return;
    try {
      await renameLocalProject(project.id, requestedName);
      await refreshSavedProjects();
      toast.success("Nome do projeto atualizado.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível renomear o projeto.");
    }
  };

  const handleDuplicateProject = async (project: LocalProject) => {
    try {
      const duplicate: LocalProject = {
        ...project,
        id: createLocalProjectId(),
        name: `${project.name} (cópia)`.slice(0, 100),
        updatedAt: Date.now(),
      };
      await saveLocalProject(duplicate);
      await refreshSavedProjects();
      toast.success("Cópia criada na biblioteca deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível duplicar o projeto.");
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteLocalProject(id);
      if (currentProjectId.current === id) currentProjectId.current = null;
      await refreshSavedProjects();
      toast.success("Projeto removido deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível excluir o projeto.");
    }
  };

  useEffect(() => () => {
    uploadAttempt.current += 1;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    if (pendingUploadUrl.current) URL.revokeObjectURL(pendingUploadUrl.current);
  }, []);
  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const words = useMemo(() => timeWords(segments), [segments]);
  const visualFramePreviews = useMemo(() => visualFrames.map((frame) => ({ ...frame, url: URL.createObjectURL(frame.blob) })), [visualFrames]);
  useEffect(() => () => visualFramePreviews.forEach((frame) => URL.revokeObjectURL(frame.url)), [visualFramePreviews]);
  const active = clips.find((c) => c.id === activeId) ?? clips[0];

  const reset = () => {
    uploadAttempt.current += 1;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    void refreshSavedJobs();
    setVisualFrames([]);
    setMultimodalInput(null);
    if (pendingUploadUrl.current) {
      URL.revokeObjectURL(pendingUploadUrl.current);
      pendingUploadUrl.current = null;
    }
    setPhase({ kind: "idle" });
    setSrc(null);
    setCurrentFile(null);
    currentProjectId.current = null;
    setClips([]);
    setSegments([]);
    setActiveId(null);
  };

  const handleFile = async (file: File, goalOverride?: string, resumeJob?: LocalJob) => {
    if (!file.type.startsWith("video/")) {
      toast.error("Escolha um arquivo de vídeo (MP4, MOV ou WebM).");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      toast.error(`O arquivo passa de ${MAX_FILE_MB} MB.`);
      return;
    }
    const attempt = ++uploadAttempt.current;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    setVisualFrames([]);
    setMultimodalInput(null);
    if (pendingUploadUrl.current) {
      URL.revokeObjectURL(pendingUploadUrl.current);
      pendingUploadUrl.current = null;
    }
    const url = URL.createObjectURL(file);
    pendingUploadUrl.current = url;
    let dur = 0;
    try {
      dur = await getDuration(url);
    } catch (e) {
      URL.revokeObjectURL(url);
      if (pendingUploadUrl.current === url) pendingUploadUrl.current = null;
      if (attempt === uploadAttempt.current) toast.error((e as Error).message);
      return;
    }
    if (attempt !== uploadAttempt.current) {
      URL.revokeObjectURL(url);
      return;
    }
    if (!Number.isFinite(dur) || dur <= 0) {
      URL.revokeObjectURL(url);
      pendingUploadUrl.current = null;
      toast.error("Não consegui identificar a duração deste vídeo. Tente outro arquivo MP4 ou WebM.");
      return;
    }
    if (dur > MAX_SECONDS) {
      URL.revokeObjectURL(url);
      pendingUploadUrl.current = null;
      toast.error("Vídeos de até 30 minutos, por enquanto.");
      return;
    }

    pendingUploadUrl.current = null;
    const jobId = resumeJob?.id ?? createLocalProjectId();
    const jobBase: LocalJob = {
      id: jobId,
      fileName: file.name,
      file,
      duration: dur,
      goal: goalOverride ?? goal.trim(),
      stage: resumeJob?.segments ? "finding" : "decoding",
      status: "processing",
      segments: resumeJob?.segments,
      createdAt: resumeJob?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    let jobSaved = false;
    let currentJob = jobBase;
    try {
      await saveLocalJob(jobBase);
      jobSaved = true;
      await refreshSavedJobs();
    } catch (error) {
      toast.warning((error as Error).message || "Não foi possível criar um ponto de retomada local.");
    }
    setSrc(url);
    setCurrentFile(file);
    currentProjectId.current = null;
    setFileName(file.name);
    setDuration(dur);
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ kind: "processing", stage: jobBase.stage, done: 0, total: 1 });

    try {
      let segs = resumeJob?.segments;
      if (!segs) {
        const { transcribeVideo } = await import("@/lib/transcribe-client");
        segs = await transcribeVideo(
          file,
          (p) => setPhase({ kind: "processing", stage: p.phase, done: p.done, total: p.total }),
          controller.signal,
        );
      }
      if (controller.signal.aborted) return;
      if (jobSaved) {
        currentJob = { ...jobBase, stage: "finding", segments: segs, updatedAt: Date.now() };
        await saveLocalJob(currentJob);
      }
      setSegments(segs);
      setPhase({ kind: "processing", stage: "finding", done: 0, total: 1 });
      const res = await runFindClips({ data: { duration: dur, segments: segs, goal: jobBase.goal || undefined } });
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(res.message);
      setClips(res.clips);
      setActiveId(res.clips[0]?.id ?? null);
      setPhase({ kind: "results" });
      if (jobSaved) {
        try {
          await deleteLocalJob(jobId);
          await refreshSavedJobs();
        } catch {
          toast.warning("A análise terminou, mas o ponto de retomada antigo não pôde ser removido.");
        }
      }
    } catch (e) {
      if (jobSaved) {
        try {
          await saveLocalJob({
            ...currentJob,
            status: controller.signal.aborted || (e as Error).name === "AbortError" ? "interrupted" : "failed",
            error: controller.signal.aborted || (e as Error).name === "AbortError" ? undefined : (e as Error).message,
            updatedAt: Date.now(),
          });
          await refreshSavedJobs();
        } catch {
          // Preserve the original processing error; local checkpoint failure is non-fatal.
        }
      }
      if ((e as Error).name === "AbortError" || controller.signal.aborted) return;
      toast.error((e as Error).message || "Algo deu errado.");
      setPhase({ kind: "idle" });
      setSrc(null);
    }
  };

  const handleResumeJob = async (job: LocalJob) => {
    try {
      setGoal(job.goal);
      const restoredFile = new File([job.file], job.fileName, { type: job.file.type || "video/mp4" });
      await handleFile(restoredFile, job.goal, job);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível retomar esta análise.");
    }
  };

  const handleDeleteJob = async (id: string) => {
    try {
      await deleteLocalJob(id);
      await refreshSavedJobs();
      toast.success("Ponto de retomada removido deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível excluir o ponto de retomada.");
    }
  };

  if (showLoginPreview) {
    return (
      <main className="login-preview relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
        <div className="login-orb login-orb-one" />
        <div className="login-orb login-orb-two" />
        <button className="absolute left-6 top-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground" onClick={() => setShowLoginPreview(false)}>
          <ArrowLeft className="size-4" /> Voltar ao estúdio
        </button>
        <section className="login-card relative z-10 w-full max-w-md rounded-[28px] border p-8 shadow-2xl sm:p-10">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
            <Scissors className="size-7 -rotate-45" />
          </div>
          <p className="mt-6 text-center text-xs font-bold uppercase tracking-[0.22em] text-primary">Corta AI Studio</p>
          <h1 className="mt-3 text-center text-3xl font-extrabold tracking-tight">Bem-vindo de volta</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Entre para acessar seus projetos e continuar de onde parou.</p>
          <div className="mt-8 space-y-4">
            <label className="block text-sm font-medium">E-mail<Input className="mt-2 h-12 rounded-xl" type="email" placeholder="voce@email.com" /></label>
            <label className="block text-sm font-medium">Senha<Input className="mt-2 h-12 rounded-xl" type="password" placeholder="Sua senha" /></label>
            <Button className="h-12 w-full rounded-xl text-sm font-bold" onClick={() => toast.info("Esta é uma demonstração visual. O login será conectado na próxima etapa.")}>Entrar <ArrowRight className="ml-2 size-4" /></Button>
          </div>
          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Seus projetos serão privados e protegidos.</div>
          <p className="mt-8 rounded-xl border border-dashed p-3 text-center text-xs text-muted-foreground">Prévia de interface · autenticação ainda não conectada</p>
        </section>
      </main>
    );
  }

  return (
    <div className="studio-shell min-h-screen">
      <aside className="studio-sidebar hidden lg:flex">
        <div className="flex items-center gap-3 px-6 py-7">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20"><Scissors className="size-5 -rotate-45" /></div>
          <div><div className="font-display text-lg font-extrabold tracking-tight">Corta AI</div><div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Studio</div></div>
        </div>
        <div className="px-4 pt-5">
          <p className="px-3 pb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
          <button className="sidebar-link active"><LayoutDashboard className="size-4" /> Visão geral</button>
          <button className="sidebar-link" onClick={() => toast.info("A biblioteca na nuvem será conectada na próxima etapa.")}><FolderOpen className="size-4" /> Meus projetos</button>
          <button className="sidebar-link" onClick={() => toast.info("Configurações estarão disponíveis em uma próxima etapa.")}><Settings2 className="size-4" /> Configurações</button>
        </div>
        <div className="mt-auto p-4">
          <div className="sidebar-help rounded-2xl p-4">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><WandSparkles className="size-4" /></div>
            <p className="mt-3 text-sm font-bold">Seu próximo vídeo pode render muito.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Encontre momentos que merecem virar conteúdo.</p>
          </div>
          <button className="sidebar-link mt-3 w-full" onClick={() => setShowLoginPreview(true)}><LogIn className="size-4" /> Prévia de login</button>
          <div className="mt-4 border-t pt-4 text-[11px] text-muted-foreground">Corta AI Studio <span className="float-right">Prévia</span></div>
        </div>
      </aside>

      <div className="min-w-0 lg:pl-[264px]">
        <header className="studio-topbar flex h-[76px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Scissors className="size-5 -rotate-45" /></div>
            <span className="font-display text-lg font-extrabold">Corta<span className="text-primary">AI</span></span>
          </div>
          <div className="hidden text-sm text-muted-foreground lg:block">Workspace <span className="mx-2 opacity-40">/</span> <span className="font-semibold text-foreground">Visão geral</span></div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden rounded-full border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground sm:inline-flex">PRÉVIA DE DESIGN</span>
            <button className="flex size-9 items-center justify-center rounded-full border bg-card text-muted-foreground hover:text-foreground" aria-label="Abrir prévia de login" onClick={() => setShowLoginPreview(true)}><LogIn className="size-4" /></button>
            {phase.kind !== "idle" && <Button variant="outline" size="sm" className="rounded-xl" onClick={reset}><ArrowLeft className="mr-1 size-4" /> Novo vídeo</Button>}
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-5 pb-16 pt-8 sm:px-8 sm:pt-10">
          {phase.kind === "idle" && (
            <>
              <section className="studio-hero relative overflow-hidden rounded-[28px] p-6 sm:p-9 lg:p-11">
                <div className="hero-glow" />
                <div className="relative z-10 max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary"><Sparkles className="size-3.5" /> Seu estúdio inteligente</div>
                  <h1 className="mt-5 max-w-xl text-4xl font-extrabold leading-[1.04] tracking-tight sm:text-5xl">Transforme vídeos longos em <span className="hero-gradient-text">cortes incríveis.</span></h1>
                  <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">A inteligência artificial encontra os melhores momentos do seu conteúdo para você publicar mais, com menos trabalho.</p>
                  <div className="mt-7 flex flex-wrap gap-3 text-xs font-medium text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Film className="size-4 text-primary" /> Análise de vídeo</span><span className="inline-flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> Seleção inteligente</span><span className="inline-flex items-center gap-1.5"><Clock3 className="size-4 text-primary" /> Mais agilidade</span></div>
                </div>
                <div className="hero-decoration" aria-hidden="true"><div className="hero-play"><Scissors className="size-12" /></div><div className="hero-ring hero-ring-a" /><div className="hero-ring hero-ring-b" /></div>
              </section>

              <section className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
                <div className="studio-panel rounded-2xl p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Comece agora</p><h2 className="mt-2 text-2xl font-extrabold">Novo projeto</h2><p className="mt-1 text-sm text-muted-foreground">Envie seu vídeo e deixe a IA encontrar os melhores cortes.</p></div>
                    <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><UploadCloud className="size-5" /></div>
                  </div>
                  <div className="mt-6"><label className="text-xs font-semibold text-muted-foreground" htmlFor="goal">O que devemos procurar? <span className="font-normal">(opcional)</span></label><Input id="goal" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} placeholder="Ex.: momentos engraçados, dicas práticas, frases marcantes" className="mt-2 h-11 rounded-xl bg-background/70" /></div>
                  <div className="mt-4 rounded-2xl border border-primary/20 bg-primary/[0.03] p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold"><Film className="size-4 text-primary" /> Usar link do YouTube</div>
                    <label htmlFor="youtube-url" className="mt-3 block text-xs font-medium text-muted-foreground">Cole o endereço de um vídeo público</label>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <Input id="youtube-url" value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="h-11 min-w-0 rounded-xl bg-background/70" />
                      <div className="flex shrink-0 gap-2"><Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!parseYouTubeUrl(youtubeUrl)} onClick={() => {
                        const parsed = parseYouTubeUrl(youtubeUrl);
                        if (parsed) toast.success(`Link reconhecido · vídeo ${parsed.videoId}${parsed.startSeconds ? ` · início em ${parsed.startSeconds}s` : ""}`);
                      }}>Validar link</Button><Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!parseYouTubeUrl(youtubeUrl)} onClick={() => void handleSaveYouTubeProject()}><Save className="mr-1 size-4" /> Salvar</Button></div>
                    </div>
                    {youtubeUrl.trim() && !parseYouTubeUrl(youtubeUrl) && <p className="mt-2 text-xs text-destructive">Cole um link válido do YouTube (vídeo, Shorts ou transmissão).</p>}
                    {parseYouTubeUrl(youtubeUrl) && <div className="mt-3 overflow-hidden rounded-xl border bg-background"><iframe title="Prévia do vídeo do YouTube" src={parseYouTubeUrl(youtubeUrl)!.embedUrl} className="aspect-video w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /><p className="px-3 py-2 text-[11px] text-muted-foreground">Prévia oficial incorporada. O ponto inicial compartilhado é preservado; a análise por URL será conectada na etapa de IA.</p></div>}
                  </div>
                  <div className="mt-4"><div className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">ou envie um arquivo</div><UploadDrop onFile={handleFile} /></div>
                </div>
                <div className="studio-panel flex flex-col rounded-2xl p-5 sm:p-7">
                  <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary"><WandSparkles className="size-5" /></div><div><h2 className="font-bold">Como funciona</h2><p className="text-xs text-muted-foreground">Do upload à publicação</p></div></div>
                  <div className="mt-6 space-y-5">
                    <div className="flex gap-3"><span className="step-number">01</span><div><p className="text-sm font-bold">Envie seu vídeo</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Escolha um arquivo para começar a análise.</p></div></div>
                    <div className="flex gap-3"><span className="step-number">02</span><div><p className="text-sm font-bold">A IA encontra os destaques</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Identifica trechos com potencial para virar cortes.</p></div></div>
                    <div className="flex gap-3"><span className="step-number">03</span><div><p className="text-sm font-bold">Edite e exporte</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Ajuste legendas e formato antes de publicar.</p></div></div>
                  </div>
                  <div className="mt-auto pt-7"><div className="rounded-xl border border-primary/15 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground"><Sparkles className="mr-1 inline size-3.5 text-primary" /> A análise atual trabalha com o áudio do vídeo. A análise visual completa está prevista para uma próxima etapa.</div></div>
                </div>
              </section>

              {savedJobs.length > 0 && (
                <section className="mt-8">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Retomar trabalho</p>
                    <h2 className="mt-1 text-2xl font-extrabold">Análises interrompidas</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Os arquivos e pontos de retomada ficam somente neste navegador. Se a transcrição já terminou, ela é reaproveitada; caso contrário, a análise recomeça pela etapa de áudio.</p>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {savedJobs.map((job) => (
                      <div key={job.id} className="studio-panel flex items-center gap-3 rounded-xl p-4">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Film className="size-5" /></div>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{job.fileName}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">{job.status === "failed" ? "Falha na análise" : "Análise não concluída"} · {job.stage === "finding" ? "seleção de cortes" : "transcrição/áudio"}</span>
                          {job.error && <span className="mt-1 block truncate text-xs text-destructive">{job.error}</span>}
                        </div>
                        <Button size="sm" className="rounded-lg" onClick={() => void handleResumeJob(job)}>Retomar</Button>
                        <button aria-label={`Excluir análise de ${job.fileName}`} className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void handleDeleteJob(job.id)}><Trash2 className="size-4" /></button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="mt-9">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Biblioteca</p><h2 className="mt-1 text-2xl font-extrabold">Meus projetos</h2><p className="mt-1 text-sm text-muted-foreground">{savedProjects.length} projeto(s) salvo(s) neste navegador.</p></div>
                  <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground"><HardDrive className="mr-1 inline size-3" /> Armazenamento local</span>
                </div>
                {savedProjects.length > 0 && <div className="mt-4"><Input aria-label="Pesquisar projetos" placeholder="Pesquisar por nome, arquivo ou link…" value={projectQuery} onChange={(event) => setProjectQuery(event.target.value)} className="max-w-md rounded-xl" /></div>}
                {savedProjects.length === 0 ? <div className="empty-projects mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-9 text-center"><div className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground"><FolderOpen className="size-6" /></div><h3 className="mt-4 font-bold">Sua biblioteca começa aqui</h3><p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">Quando encontrar seus cortes, salve o projeto para reabri-lo neste mesmo navegador.</p><span className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary"><LockKeyhole className="size-3.5" /> Seus arquivos não são enviados à nuvem por este recurso</span></div> : filterLocalProjects(savedProjects, projectQuery).length === 0 ? <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum projeto corresponde à pesquisa.</p> : <div className="mt-4 grid gap-3 md:grid-cols-2">{filterLocalProjects(savedProjects, projectQuery).map((project) => <div key={project.id} className="studio-panel flex items-center gap-3 rounded-xl p-4"><div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Film className="size-5" /></div><button className="min-w-0 flex-1 text-left" onClick={() => void handleOpenProject(project)}><span className="block truncate text-sm font-semibold">{project.name}</span><span className="mt-1 block text-xs text-muted-foreground">{new Date(project.updatedAt).toLocaleString()} · {project.sourceType === "youtube" || project.sourceUrl ? "Link do YouTube" : `${project.clips.length} cortes`}</span><span className="mt-1 block text-[11px] text-muted-foreground">{project.fileName}</span></button><div className="flex shrink-0 items-center gap-1"><button aria-label={`Renomear ${project.name}`} title="Renomear" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" onClick={() => void handleRenameProject(project)}><Pencil className="size-4" /></button><button aria-label={`Duplicar ${project.name}`} title="Duplicar" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" onClick={() => void handleDuplicateProject(project)}><Copy className="size-4" /></button><button aria-label={`Excluir ${project.name}`} title="Excluir" className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void handleDeleteProject(project.id)}><Trash2 className="size-4" /></button></div></div>)}</div>}
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">A biblioteca guarda arquivos e metadados somente neste navegador. Limpar os dados do site pode apagar os projetos; não existe sincronização ou backup em nuvem nesta etapa.</p>
              </section>Memo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft, ArrowRight, Clock3, Copy, Film, FolderOpen, LayoutDashboard, LockKeyhole, Pencil,
  LogIn, Scissors, Settings2, Sparkles, UploadCloud, WandSparkles, Save, Trash2, HardDrive,
} from "lucide-react";
import { toast } from "sonner";

import { ClipCard } from "@/components/corta/ClipCard";
import { ClipStudio } from "@/components/corta/ClipStudio";
import { ProgressPanel, type Stage } from "@/components/corta/ProgressPanel";
import { MAX_FILE_MB, UploadDrop } from "@/components/corta/UploadDrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findClips } from "@/lib/clips.functions";
import { timeWords, type Clip, type Segment } from "@/lib/clips";
import { parseYouTubeUrl } from "@/lib/youtube";
import { captureVideoFrames, type CapturedVideoFrame } from "@/lib/video-frames";
import { buildMultimodalAnalysisInput, type MultimodalAnalysisInput } from "@/lib/multimodal-input";
import { createLocalProjectId, deleteLocalProject, filterLocalProjects, listLocalProjects, renameLocalProject, saveLocalProject, type LocalProject } from "@/lib/local-projects";
import { deleteLocalJob, listLocalJobs, saveLocalJob, type LocalJob } from "@/lib/local-jobs";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Corta AI Studio — seu estúdio de cortes com IA" },
      { name: "description", content: "Transforme vídeos longos em cortes prontos para publicar." },
      { property: "og:title", content: "Corta AI Studio" },
      { property: "og:description", content: "Encontre os melhores momentos dos seus vídeos com inteligência artificial." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: Index,
});

type Phase =
  | { kind: "idle" }
  | { kind: "processing"; stage: Stage; done: number; total: number }
  | { kind: "results" };

const MAX_SECONDS = 30 * 60;

function getDuration(src: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    let settled = false;
    const timeout = window.setTimeout(() => finish(new Error("A leitura dos dados do vídeo demorou demais.")), 15_000);

    const cleanup = () => {
      window.clearTimeout(timeout);
      video.removeEventListener("loadedmetadata", onLoaded);
      video.removeEventListener("error", onError);
      video.removeAttribute("src");
      video.load();
    };
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      const duration = video.duration;
      cleanup();
      if (error) reject(error);
      else resolve(duration);
    };
    const onLoaded = () => finish();
    const onError = () => finish(new Error("Não consegui abrir este vídeo."));

    video.preload = "metadata";
    video.addEventListener("loadedmetadata", onLoaded, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.src = src;
  });
}

function Index() {
  const runFindClips = useServerFn(findClips);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [goal, setGoal] = useState("");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showLoginPreview, setShowLoginPreview] = useState(false);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [visualFrames, setVisualFrames] = useState<CapturedVideoFrame[]>([]);
  const [multimodalInput, setMultimodalInput] = useState<MultimodalAnalysisInput | null>(null);
  const [visualCaptureProgress, setVisualCaptureProgress] = useState<{ done: number; total: number } | null>(null);
  const visualCaptureAbort = useRef<AbortController | null>(null);
  const [savedProjects, setSavedProjects] = useState<LocalProject[]>([]);\n  const [projectQuery, setProjectQuery] = useState("");
  const [savedJobs, setSavedJobs] = useState<LocalJob[]>([]);
  const currentProjectId = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const uploadAttempt = useRef(0);
  const pendingUploadUrl = useRef<string | null>(null);

  const refreshSavedJobs = async () => {
    try {
      setSavedJobs(await listLocalJobs());
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar as análises interrompidas.");
    }
  };

  const refreshSavedProjects = async () => {
    try {
      setSavedProjects(await listLocalProjects());
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar a biblioteca local.");
    }
  };

  useEffect(() => {
    void refreshSavedProjects();
    void refreshSavedJobs();
  }, []);

  const handleCaptureVisualFrames = async () => {
    if (!currentFile || !duration || visualCaptureProgress) return;
    const controller = new AbortController();
    visualCaptureAbort.current?.abort();
    visualCaptureAbort.current = controller;
    setVisualCaptureProgress({ done: 0, total: 60 });
    setVisualFrames([]);
    setMultimodalInput(null);
    try {
      const frames = await captureVideoFrames(currentFile, duration, {
        maxFrames: 60,
        maxWidth: 640,
        quality: 0.7,
        maxTotalBytes: 12 * 1024 * 1024,
        signal: controller.signal,
        onProgress: (done, total) => setVisualCaptureProgress({ done, total }),
      });
      if (controller.signal.aborted) return;
      const alignedInput = buildMultimodalAnalysisInput(duration, segments, frames);
      setVisualFrames(frames);
      setMultimodalInput(alignedInput);
      toast.success(`${frames.length} quadros capturados e sincronizados com a transcrição.`);
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error((error as Error).message || "Não foi possível capturar as imagens.");
    } finally {
      if (visualCaptureAbort.current === controller) visualCaptureAbort.current = null;
      setVisualCaptureProgress(null);
    }
  };

  const handleSaveProject = async () => {
    if (!currentFile || phase.kind !== "results" || !clips.length) return;
    const id = currentProjectId.current ?? createLocalProjectId();
    try {
      await saveLocalProject({
        id,
        name: fileName || currentFile.name,
        fileName: currentFile.name,
        file: currentFile,
        duration,
        goal,
        segments,
        clips,
        activeId,
        updatedAt: Date.now(),
      });
      currentProjectId.current = id;
      await refreshSavedProjects();
      toast.success("Projeto salvo neste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível salvar o projeto.");
    }
  };

  const handleSaveYouTubeProject = async () => {
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!parsed) return;
    const existing = savedProjects.find((project) => project.sourceType === "youtube" && project.sourceUrl && parseYouTubeUrl(project.sourceUrl)?.videoId === parsed.videoId);
    const id = existing?.id ?? createLocalProjectId();
    try {
      await saveLocalProject({
        id,
        name: `YouTube · ${parsed.videoId}`,
        fileName: `YouTube · ${parsed.videoId}`,
        sourceType: "youtube",
        sourceUrl: parsed.canonicalUrl,
        duration: 0,
        goal,
        segments: [],
        clips: [],
        activeId: null,
        updatedAt: Date.now(),
      });
      currentProjectId.current = id;
      await refreshSavedProjects();
      toast.success(existing ? "Link do YouTube atualizado na biblioteca." : "Link salvo na biblioteca deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível salvar o link.");
    }
  };

  const handleOpenProject = async (project: LocalProject) => {
    try {
      const isYouTubeProject = project.sourceType === "youtube" || Boolean(project.sourceUrl);
      if (!isYouTubeProject && !project.file) {
        throw new Error("O arquivo original não está disponível neste projeto.");
      }
      uploadAttempt.current += 1;
      abort.current?.abort();
      visualCaptureAbort.current?.abort();
      setVisualFrames([]);
      setMultimodalInput(null);
      if (pendingUploadUrl.current) {
        URL.revokeObjectURL(pendingUploadUrl.current);
        pendingUploadUrl.current = null;
      }
      if (isYouTubeProject) {
        setSrc(null);
        setCurrentFile(null);
        setFileName(project.fileName);
        setYoutubeUrl(project.sourceUrl ?? "");
        setGoal(project.goal);
        setDuration(0);
        setSegments([]);
        setClips([]);
        setActiveId(null);
        currentProjectId.current = project.id;
        setPhase({ kind: "idle" });
        toast.info("Link reaberto. A análise automática do YouTube ainda está em integração.");
        return;
      }
      if (!project.file) throw new Error("O arquivo original não está disponível neste projeto.");
      const restoredFile = new File([project.file], project.fileName, { type: project.file.type || "video/mp4" });
      const nextUrl = URL.createObjectURL(restoredFile);
      setSrc(nextUrl);
      setCurrentFile(restoredFile);
      setFileName(project.fileName);
      setDuration(project.duration);
      setGoal(project.goal);
      setSegments(project.segments);
      setClips(project.clips);
      setActiveId(project.activeId ?? project.clips[0]?.id ?? null);
      currentProjectId.current = project.id;
      setPhase({ kind: "results" });
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível reabrir este projeto.");
    }
  };

  const handleRenameProject = async (project: LocalProject) => {
    const requestedName = window.prompt("Novo nome do projeto:", project.name);
    if (requestedName === null || requestedName.trim() === project.name) return;
    try {
      await renameLocalProject(project.id, requestedName);
      await refreshSavedProjects();
      toast.success("Nome do projeto atualizado.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível renomear o projeto.");
    }
  };

  const handleDuplicateProject = async (project: LocalProject) => {
    try {
      const duplicate: LocalProject = {
        ...project,
        id: createLocalProjectId(),
        name: `${project.name} (cópia)`.slice(0, 100),
        updatedAt: Date.now(),
      };
      await saveLocalProject(duplicate);
      await refreshSavedProjects();
      toast.success("Cópia criada na biblioteca deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível duplicar o projeto.");
    }
  };

  const handleDeleteProject = async (id: string) => {
    try {
      await deleteLocalProject(id);
      if (currentProjectId.current === id) currentProjectId.current = null;
      await refreshSavedProjects();
      toast.success("Projeto removido deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível excluir o projeto.");
    }
  };

  useEffect(() => () => {
    uploadAttempt.current += 1;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    if (pendingUploadUrl.current) URL.revokeObjectURL(pendingUploadUrl.current);
  }, []);
  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const words = useMemo(() => timeWords(segments), [segments]);
  const visualFramePreviews = useMemo(() => visualFrames.map((frame) => ({ ...frame, url: URL.createObjectURL(frame.blob) })), [visualFrames]);
  useEffect(() => () => visualFramePreviews.forEach((frame) => URL.revokeObjectURL(frame.url)), [visualFramePreviews]);
  const active = clips.find((c) => c.id === activeId) ?? clips[0];

  const reset = () => {
    uploadAttempt.current += 1;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    void refreshSavedJobs();
    setVisualFrames([]);
    setMultimodalInput(null);
    if (pendingUploadUrl.current) {
      URL.revokeObjectURL(pendingUploadUrl.current);
      pendingUploadUrl.current = null;
    }
    setPhase({ kind: "idle" });
    setSrc(null);
    setCurrentFile(null);
    currentProjectId.current = null;
    setClips([]);
    setSegments([]);
    setActiveId(null);
  };

  const handleFile = async (file: File, goalOverride?: string, resumeJob?: LocalJob) => {
    if (!file.type.startsWith("video/")) {
      toast.error("Escolha um arquivo de vídeo (MP4, MOV ou WebM).");
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      toast.error(`O arquivo passa de ${MAX_FILE_MB} MB.`);
      return;
    }
    const attempt = ++uploadAttempt.current;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    setVisualFrames([]);
    setMultimodalInput(null);
    if (pendingUploadUrl.current) {
      URL.revokeObjectURL(pendingUploadUrl.current);
      pendingUploadUrl.current = null;
    }
    const url = URL.createObjectURL(file);
    pendingUploadUrl.current = url;
    let dur = 0;
    try {
      dur = await getDuration(url);
    } catch (e) {
      URL.revokeObjectURL(url);
      if (pendingUploadUrl.current === url) pendingUploadUrl.current = null;
      if (attempt === uploadAttempt.current) toast.error((e as Error).message);
      return;
    }
    if (attempt !== uploadAttempt.current) {
      URL.revokeObjectURL(url);
      return;
    }
    if (!Number.isFinite(dur) || dur <= 0) {
      URL.revokeObjectURL(url);
      pendingUploadUrl.current = null;
      toast.error("Não consegui identificar a duração deste vídeo. Tente outro arquivo MP4 ou WebM.");
      return;
    }
    if (dur > MAX_SECONDS) {
      URL.revokeObjectURL(url);
      pendingUploadUrl.current = null;
      toast.error("Vídeos de até 30 minutos, por enquanto.");
      return;
    }

    pendingUploadUrl.current = null;
    const jobId = resumeJob?.id ?? createLocalProjectId();
    const jobBase: LocalJob = {
      id: jobId,
      fileName: file.name,
      file,
      duration: dur,
      goal: goalOverride ?? goal.trim(),
      stage: resumeJob?.segments ? "finding" : "decoding",
      status: "processing",
      segments: resumeJob?.segments,
      createdAt: resumeJob?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    let jobSaved = false;
    let currentJob = jobBase;
    try {
      await saveLocalJob(jobBase);
      jobSaved = true;
      await refreshSavedJobs();
    } catch (error) {
      toast.warning((error as Error).message || "Não foi possível criar um ponto de retomada local.");
    }
    setSrc(url);
    setCurrentFile(file);
    currentProjectId.current = null;
    setFileName(file.name);
    setDuration(dur);
    const controller = new AbortController();
    abort.current = controller;
    setPhase({ kind: "processing", stage: jobBase.stage, done: 0, total: 1 });

    try {
      let segs = resumeJob?.segments;
      if (!segs) {
        const { transcribeVideo } = await import("@/lib/transcribe-client");
        segs = await transcribeVideo(
          file,
          (p) => setPhase({ kind: "processing", stage: p.phase, done: p.done, total: p.total }),
          controller.signal,
        );
      }
      if (controller.signal.aborted) return;
      if (jobSaved) {
        currentJob = { ...jobBase, stage: "finding", segments: segs, updatedAt: Date.now() };
        await saveLocalJob(currentJob);
      }
      setSegments(segs);
      setPhase({ kind: "processing", stage: "finding", done: 0, total: 1 });
      const res = await runFindClips({ data: { duration: dur, segments: segs, goal: jobBase.goal || undefined } });
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(res.message);
      setClips(res.clips);
      setActiveId(res.clips[0]?.id ?? null);
      setPhase({ kind: "results" });
      if (jobSaved) {
        try {
          await deleteLocalJob(jobId);
          await refreshSavedJobs();
        } catch {
          toast.warning("A análise terminou, mas o ponto de retomada antigo não pôde ser removido.");
        }
      }
    } catch (e) {
      if (jobSaved) {
        try {
          await saveLocalJob({
            ...currentJob,
            status: controller.signal.aborted || (e as Error).name === "AbortError" ? "interrupted" : "failed",
            error: controller.signal.aborted || (e as Error).name === "AbortError" ? undefined : (e as Error).message,
            updatedAt: Date.now(),
          });
          await refreshSavedJobs();
        } catch {
          // Preserve the original processing error; local checkpoint failure is non-fatal.
        }
      }
      if ((e as Error).name === "AbortError" || controller.signal.aborted) return;
      toast.error((e as Error).message || "Algo deu errado.");
      setPhase({ kind: "idle" });
      setSrc(null);
    }
  };

  const handleResumeJob = async (job: LocalJob) => {
    try {
      setGoal(job.goal);
      const restoredFile = new File([job.file], job.fileName, { type: job.file.type || "video/mp4" });
      await handleFile(restoredFile, job.goal, job);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível retomar esta análise.");
    }
  };

  const handleDeleteJob = async (id: string) => {
    try {
      await deleteLocalJob(id);
      await refreshSavedJobs();
      toast.success("Ponto de retomada removido deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível excluir o ponto de retomada.");
    }
  };

  if (showLoginPreview) {
    return (
      <main className="login-preview relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
        <div className="login-orb login-orb-one" />
        <div className="login-orb login-orb-two" />
        <button className="absolute left-6 top-6 inline-flex items-center gap-2 text-sm text-muted-foreground transition hover:text-foreground" onClick={() => setShowLoginPreview(false)}>
          <ArrowLeft className="size-4" /> Voltar ao estúdio
        </button>
        <section className="login-card relative z-10 w-full max-w-md rounded-[28px] border p-8 shadow-2xl sm:p-10">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
            <Scissors className="size-7 -rotate-45" />
          </div>
          <p className="mt-6 text-center text-xs font-bold uppercase tracking-[0.22em] text-primary">Corta AI Studio</p>
          <h1 className="mt-3 text-center text-3xl font-extrabold tracking-tight">Bem-vindo de volta</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Entre para acessar seus projetos e continuar de onde parou.</p>
          <div className="mt-8 space-y-4">
            <label className="block text-sm font-medium">E-mail<Input className="mt-2 h-12 rounded-xl" type="email" placeholder="voce@email.com" /></label>
            <label className="block text-sm font-medium">Senha<Input className="mt-2 h-12 rounded-xl" type="password" placeholder="Sua senha" /></label>
            <Button className="h-12 w-full rounded-xl text-sm font-bold" onClick={() => toast.info("Esta é uma demonstração visual. O login será conectado na próxima etapa.")}>Entrar <ArrowRight className="ml-2 size-4" /></Button>
          </div>
          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Seus projetos serão privados e protegidos.</div>
          <p className="mt-8 rounded-xl border border-dashed p-3 text-center text-xs text-muted-foreground">Prévia de interface · autenticação ainda não conectada</p>
        </section>
      </main>
    );
  }

  return (
    <div className="studio-shell min-h-screen">
      <aside className="studio-sidebar hidden lg:flex">
        <div className="flex items-center gap-3 px-6 py-7">
          <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-primary/20"><Scissors className="size-5 -rotate-45" /></div>
          <div><div className="font-display text-lg font-extrabold tracking-tight">Corta AI</div><div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Studio</div></div>
        </div>
        <div className="px-4 pt-5">
          <p className="px-3 pb-3 text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">Workspace</p>
          <button className="sidebar-link active"><LayoutDashboard className="size-4" /> Visão geral</button>
          <button className="sidebar-link" onClick={() => toast.info("A biblioteca na nuvem será conectada na próxima etapa.")}><FolderOpen className="size-4" /> Meus projetos</button>
          <button className="sidebar-link" onClick={() => toast.info("Configurações estarão disponíveis em uma próxima etapa.")}><Settings2 className="size-4" /> Configurações</button>
        </div>
        <div className="mt-auto p-4">
          <div className="sidebar-help rounded-2xl p-4">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><WandSparkles className="size-4" /></div>
            <p className="mt-3 text-sm font-bold">Seu próximo vídeo pode render muito.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Encontre momentos que merecem virar conteúdo.</p>
          </div>
          <button className="sidebar-link mt-3 w-full" onClick={() => setShowLoginPreview(true)}><LogIn className="size-4" /> Prévia de login</button>
          <div className="mt-4 border-t pt-4 text-[11px] text-muted-foreground">Corta AI Studio <span className="float-right">Prévia</span></div>
        </div>
      </aside>

      <div className="min-w-0 lg:pl-[264px]">
        <header className="studio-topbar flex h-[76px] items-center justify-between px-5 sm:px-8">
          <div className="flex items-center gap-3 lg:hidden">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Scissors className="size-5 -rotate-45" /></div>
            <span className="font-display text-lg font-extrabold">Corta<span className="text-primary">AI</span></span>
          </div>
          <div className="hidden text-sm text-muted-foreground lg:block">Workspace <span className="mx-2 opacity-40">/</span> <span className="font-semibold text-foreground">Visão geral</span></div>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden rounded-full border px-3 py-1.5 text-[11px] font-semibold text-muted-foreground sm:inline-flex">PRÉVIA DE DESIGN</span>
            <button className="flex size-9 items-center justify-center rounded-full border bg-card text-muted-foreground hover:text-foreground" aria-label="Abrir prévia de login" onClick={() => setShowLoginPreview(true)}><LogIn className="size-4" /></button>
            {phase.kind !== "idle" && <Button variant="outline" size="sm" className="rounded-xl" onClick={reset}><ArrowLeft className="mr-1 size-4" /> Novo vídeo</Button>}
          </div>
        </header>

        <main className="mx-auto max-w-[1440px] px-5 pb-16 pt-8 sm:px-8 sm:pt-10">
          {phase.kind === "idle" && (
            <>
              <section className="studio-hero relative overflow-hidden rounded-[28px] p-6 sm:p-9 lg:p-11">
                <div className="hero-glow" />
                <div className="relative z-10 max-w-2xl">
                  <div className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary"><Sparkles className="size-3.5" /> Seu estúdio inteligente</div>
                  <h1 className="mt-5 max-w-xl text-4xl font-extrabold leading-[1.04] tracking-tight sm:text-5xl">Transforme vídeos longos em <span className="hero-gradient-text">cortes incríveis.</span></h1>
                  <p className="mt-4 max-w-lg text-sm leading-relaxed text-muted-foreground sm:text-base">A inteligência artificial encontra os melhores momentos do seu conteúdo para você publicar mais, com menos trabalho.</p>
                  <div className="mt-7 flex flex-wrap gap-3 text-xs font-medium text-muted-foreground"><span className="inline-flex items-center gap-1.5"><Film className="size-4 text-primary" /> Análise de vídeo</span><span className="inline-flex items-center gap-1.5"><Sparkles className="size-4 text-primary" /> Seleção inteligente</span><span className="inline-flex items-center gap-1.5"><Clock3 className="size-4 text-primary" /> Mais agilidade</span></div>
                </div>
                <div className="hero-decoration" aria-hidden="true"><div className="hero-play"><Scissors className="size-12" /></div><div className="hero-ring hero-ring-a" /><div className="hero-ring hero-ring-b" /></div>
              </section>

              <section className="mt-8 grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
                <div className="studio-panel rounded-2xl p-5 sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Comece agora</p><h2 className="mt-2 text-2xl font-extrabold">Novo projeto</h2><p className="mt-1 text-sm text-muted-foreground">Envie seu vídeo e deixe a IA encontrar os melhores cortes.</p></div>
                    <div className="flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary"><UploadCloud className="size-5" /></div>
                  </div>
                  <div className="mt-6"><label className="text-xs font-semibold text-muted-foreground" htmlFor="goal">O que devemos procurar? <span className="font-normal">(opcional)</span></label><Input id="goal" value={goal} maxLength={300} onChange={(e) => setGoal(e.target.value)} placeholder="Ex.: momentos engraçados, dicas práticas, frases marcantes" className="mt-2 h-11 rounded-xl bg-background/70" /></div>
                  <div className="mt-4 rounded-2xl border border-primary/20 bg-primary/[0.03] p-4">
                    <div className="flex items-center gap-2 text-sm font-semibold"><Film className="size-4 text-primary" /> Usar link do YouTube</div>
                    <label htmlFor="youtube-url" className="mt-3 block text-xs font-medium text-muted-foreground">Cole o endereço de um vídeo público</label>
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <Input id="youtube-url" value={youtubeUrl} onChange={(e) => setYoutubeUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=..." className="h-11 min-w-0 rounded-xl bg-background/70" />
                      <div className="flex shrink-0 gap-2"><Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!parseYouTubeUrl(youtubeUrl)} onClick={() => {
                        const parsed = parseYouTubeUrl(youtubeUrl);
                        if (parsed) toast.success(`Link reconhecido · vídeo ${parsed.videoId}${parsed.startSeconds ? ` · início em ${parsed.startSeconds}s` : ""}`);
                      }}>Validar link</Button><Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!parseYouTubeUrl(youtubeUrl)} onClick={() => void handleSaveYouTubeProject()}><Save className="mr-1 size-4" /> Salvar</Button></div>
                    </div>
                    {youtubeUrl.trim() && !parseYouTubeUrl(youtubeUrl) && <p className="mt-2 text-xs text-destructive">Cole um link válido do YouTube (vídeo, Shorts ou transmissão).</p>}
                    {parseYouTubeUrl(youtubeUrl) && <div className="mt-3 overflow-hidden rounded-xl border bg-background"><iframe title="Prévia do vídeo do YouTube" src={parseYouTubeUrl(youtubeUrl)!.embedUrl} className="aspect-video w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /><p className="px-3 py-2 text-[11px] text-muted-foreground">Prévia oficial incorporada. O ponto inicial compartilhado é preservado; a análise por URL será conectada na etapa de IA.</p></div>}
                  </div>
                  <div className="mt-4"><div className="mb-2 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">ou envie um arquivo</div><UploadDrop onFile={handleFile} /></div>
                </div>
                <div className="studio-panel flex flex-col rounded-2xl p-5 sm:p-7">
                  <div className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary"><WandSparkles className="size-5" /></div><div><h2 className="font-bold">Como funciona</h2><p className="text-xs text-muted-foreground">Do upload à publicação</p></div></div>
                  <div className="mt-6 space-y-5">
                    <div className="flex gap-3"><span className="step-number">01</span><div><p className="text-sm font-bold">Envie seu vídeo</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Escolha um arquivo para começar a análise.</p></div></div>
                    <div className="flex gap-3"><span className="step-number">02</span><div><p className="text-sm font-bold">A IA encontra os destaques</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Identifica trechos com potencial para virar cortes.</p></div></div>
                    <div className="flex gap-3"><span className="step-number">03</span><div><p className="text-sm font-bold">Edite e exporte</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">Ajuste legendas e formato antes de publicar.</p></div></div>
                  </div>
                  <div className="mt-auto pt-7"><div className="rounded-xl border border-primary/15 bg-primary/5 p-3 text-xs leading-relaxed text-muted-foreground"><Sparkles className="mr-1 inline size-3.5 text-primary" /> A análise atual trabalha com o áudio do vídeo. A análise visual completa está prevista para uma próxima etapa.</div></div>
                </div>
              </section>

              {savedJobs.length > 0 && (
                <section className="mt-8">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Retomar trabalho</p>
                    <h2 className="mt-1 text-2xl font-extrabold">Análises interrompidas</h2>
                    <p className="mt-1 text-sm text-muted-foreground">Os arquivos e pontos de retomada ficam somente neste navegador. Se a transcrição já terminou, ela é reaproveitada; caso contrário, a análise recomeça pela etapa de áudio.</p>
                  </div>
                  <div className="mt-4 grid gap-3 md:grid-cols-2">
                    {savedJobs.map((job) => (
                      <div key={job.id} className="studio-panel flex items-center gap-3 rounded-xl p-4">
                        <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Film className="size-5" /></div>
                        <div className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold">{job.fileName}</span>
                          <span className="mt-1 block text-xs text-muted-foreground">{job.status === "failed" ? "Falha na análise" : "Análise não concluída"} · {job.stage === "finding" ? "seleção de cortes" : "transcrição/áudio"}</span>
                          {job.error && <span className="mt-1 block truncate text-xs text-destructive">{job.error}</span>}
                        </div>
                        <Button size="sm" className="rounded-lg" onClick={() => void handleResumeJob(job)}>Retomar</Button>
                        <button aria-label={`Excluir análise de ${job.fileName}`} className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void handleDeleteJob(job.id)}><Trash2 className="size-4" /></button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section className="mt-9">
                <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Biblioteca</p><h2 className="mt-1 text-2xl font-extrabold">Projetos recentes</h2><p className="mt-1 text-sm text-muted-foreground">Projetos salvos neste navegador.</p></div><span className="rounded-full border px-3 py-1 text-xs text-muted-foreground"><HardDrive className="mr-1 inline size-3" /> Armazenamento local</span></div>
                {savedProjects.length === 0 ? <div className="empty-projects mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-9 text-center"><div className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground"><FolderOpen className="size-6" /></div><h3 className="mt-4 font-bold">Sua biblioteca começa aqui</h3><p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">Quando encontrar seus cortes, salve o projeto para reabri-lo neste mesmo navegador.</p><span className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary"><LockKeyhole className="size-3.5" /> Seus arquivos não são enviados à nuvem por este recurso</span></div> : <div className="mt-4 grid gap-3 md:grid-cols-2">{savedProjects.map((project) => <div key={project.id} className="studio-panel flex items-center gap-3 rounded-xl p-4"><div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Film className="size-5" /></div><button className="min-w-0 flex-1 text-left" onClick={() => void handleOpenProject(project)}><span className="block truncate text-sm font-semibold">{project.name}</span><span className="mt-1 block text-xs text-muted-foreground">{new Date(project.updatedAt).toLocaleString()} · {project.sourceType === "youtube" || project.sourceUrl ? "Link do YouTube" : `${project.clips.length} cortes`}</span></button><button aria-label={`Excluir ${project.name}`} className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void handleDeleteProject(project.id)}><Trash2 className="size-4" /></button></div>)}</div>}
              </section>
            </>
          )}

          {phase.kind === "processing" && <section className="mx-auto max-w-xl pt-8"><p className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{fileName}</p><h1 className="mt-2 text-4xl font-extrabold">Analisando seu vídeo…</h1><p className="mt-2 text-sm text-muted-foreground">Estamos trabalhando para encontrar os momentos que merecem destaque.</p><div className="mt-6"><ProgressPanel stage={phase.stage} done={phase.done} total={phase.total} /></div></section>}

          {phase.kind === "results" && src && active && <section className="pt-4">
            <div className="mb-6 rounded-2xl border border-border bg-card p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Análise visual · teste local</p>
                  <h2 className="mt-1 text-lg font-bold">Capturar quadros do vídeo</h2>
                  <p className="mt-1 text-sm text-muted-foreground">Gera até 60 imagens reduzidas no seu navegador. Nada é enviado à IA ou salvo na nuvem nesta etapa.</p>
                </div>
                {visualCaptureProgress ? (
                  <Button variant="outline" className="rounded-xl" onClick={() => visualCaptureAbort.current?.abort()}>
                    Cancelar · {visualCaptureProgress.done}/{visualCaptureProgress.total}
                  </Button>
                ) : (
                  <Button variant="outline" className="rounded-xl" onClick={() => void handleCaptureVisualFrames()} disabled={!currentFile}>
                    <Film className="mr-2 size-4" /> {visualFrames.length ? "Capturar novamente" : "Capturar imagens"}
                  </Button>
                )}
              </div>
              {visualFrames.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-xs text-muted-foreground">{visualFrames.length} quadros capturados localmente · prévia das imagens:</p>
                  <div className="flex gap-2 overflow-x-auto pb-2">
                    {visualFramePreviews.filter((_, index) => index % Math.max(1, Math.ceil(visualFramePreviews.length / 12)) === 0).map((frame) => (
                      <figure key={frame.index} className="w-24 shrink-0">
                        <img src={frame.url} alt={`Quadro capturado em ${frame.time.toFixed(1)} segundos`} className="aspect-video w-full rounded-lg border border-border bg-muted object-cover" />
                        <figcaption className="mt-1 text-center font-mono text-[10px] text-muted-foreground">{Math.floor(frame.time / 60)}:{String(Math.floor(frame.time % 60)).padStart(2, "0")}</figcaption>
                      </figure>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-muted-foreground">{multimodalInput?.frames.filter((frame) => frame.nearbySpeech.length > 0).length ?? 0} quadros relacionados a trechos de fala. Imagens temporárias na memória desta aba; ainda não foram enviadas à IA.</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-extrabold sm:text-4xl"><Sparkles className="mr-2 inline size-7 text-primary" />{clips.length} cortes encontrados</h1><p className="mt-1 w-full font-mono text-xs text-muted-foreground">{fileName}</p></div><Button variant="outline" className="rounded-xl" onClick={() => void handleSaveProject()} disabled={!currentFile}><Save className="mr-2 size-4" /> Salvar projeto</Button></div><div className="mt-6 grid gap-8 lg:grid-cols-[340px_1fr]"><div className="order-2 space-y-3 lg:order-1">{clips.map((c, i) => <ClipCard key={c.id} clip={c} index={i} active={c.id === active.id} onSelect={() => { setActiveId(c.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />)}</div><div className="order-1 lg:order-2"><ClipStudio src={src} clip={active} words={words} duration={duration} onChange={(next) => setClips((all) => all.map((c) => (c.id === active.id ? next : c)))} /></div></div></section>}
        </main>
      </div>
    </div>
  );
}
