import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowLeft, ArrowRight, Clock3, Copy, Download, Film, FolderOpen, LayoutDashboard, LockKeyhole, Pencil,
  LogIn, Scissors, Settings2, Sparkles, UploadCloud, WandSparkles, Save, Trash2, HardDrive,
} from "lucide-react";
import { toast } from "sonner";

import { ClipCard } from "@/components/corta/ClipCard";
import { ClipStudio } from "@/components/corta/ClipStudio";
import { ProjectBatchExport } from "@/components/corta/ProjectBatchExport";
import { ProgressPanel, type Stage } from "@/components/corta/ProgressPanel";
import { MAX_FILE_MB, UploadDrop } from "@/components/corta/UploadDrop";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_CLIPS, splitClipAt, timeWords, type Clip, type Segment } from "@/lib/clips";
import { buildYouTubeClipEmbedUrl, parseYouTubeUrl } from "@/lib/youtube";
import { captureVideoFrames, type CapturedVideoFrame } from "@/lib/video-frames";
import { captureAudioEvidence, type CapturedAudioEvidence } from "@/lib/audio-evidence";
import { buildMultimodalAnalysisInput, type MultimodalAnalysisInput } from "@/lib/multimodal-input";
import { createLocalProjectId, deleteLocalProject, filterLocalProjects, listLocalProjectsWithIssues, renameLocalProject, saveLocalProject, type LocalProject } from "@/lib/local-projects";
import { canDeleteLocalJob, canResumeLocalJob, deleteLocalJob, listLocalJobsWithIssues, saveLocalJob, withLocalJobLock, type LocalJob } from "@/lib/local-jobs";
import { exportLocalProjectBackup, importLocalProjectBackup } from "@/lib/project-backup";
import { detectSceneChanges, type SceneChange } from "@/lib/scene-detection";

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

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      if (typeof reader.result === "string") resolve(reader.result);
      else reject(new Error("Não foi possível preparar um quadro visual."));
    }, { once: true });
    reader.addEventListener("error", () => reject(new Error("Falha ao preparar a análise visual.")), { once: true });
    reader.readAsDataURL(blob);
  });
}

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
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [src, setSrc] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [goal, setGoal] = useState("");
  const [minClipSeconds, setMinClipSeconds] = useState(15);
  const [maxClipSeconds, setMaxClipSeconds] = useState(60);
  const [maxClips, setMaxClips] = useState(12);
  const [selectionMode, setSelectionMode] = useState<"best-moments" | "sequential" | "hybrid">("best-moments");
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [duration, setDuration] = useState(0);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [clips, setClips] = useState<Clip[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [privateTestStatus, setPrivateTestStatus] = useState<"checking" | "disabled" | "locked" | "ready" | "error">("checking");
  const [privateTestKey, setPrivateTestKey] = useState("");
  const [privateTestBusy, setPrivateTestBusy] = useState(false);
  const [privateTestError, setPrivateTestError] = useState("");
  const [showLoginPreview, setShowLoginPreview] = useState(false);
  const [authMode, setAuthMode] = useState<"login" | "signup">("login");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [signupPasswordConfirm, setSignupPasswordConfirm] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [youtubeConsent, setYoutubeConsent] = useState(false);
  const [youtubeLayout, setYoutubeLayout] = useState<"portrait" | "landscape">("portrait");
  const [youtubeAnalysisBusy, setYoutubeAnalysisBusy] = useState(false);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [visualFrames, setVisualFrames] = useState<CapturedVideoFrame[]>([]);
  const [sceneChanges, setSceneChanges] = useState<SceneChange[]>([]);
  const [detectingScenes, setDetectingScenes] = useState(false);
  const [sceneDetectionProgress, setSceneDetectionProgress] = useState<{ done: number; total: number } | null>(null);
  const sceneDetectionAbort = useRef<AbortController | null>(null);
  const [audioEvidence, setAudioEvidence] = useState<CapturedAudioEvidence[]>([]);
  const [multimodalInput, setMultimodalInput] = useState<MultimodalAnalysisInput | null>(null);
  const [visualCaptureProgress, setVisualCaptureProgress] = useState<{ done: number; total: number } | null>(null);
  const [audioCaptureProgress, setAudioCaptureProgress] = useState<{ done: number; total: number } | null>(null);
  const visualCaptureAbort = useRef<AbortController | null>(null);
  const audioCaptureAbort = useRef<AbortController | null>(null);
  const [savedProjects, setSavedProjects] = useState<LocalProject[]>([]);
  const [invalidSavedProjectCount, setInvalidSavedProjectCount] = useState(0);
  const [projectQuery, setProjectQuery] = useState("");
  const [importingBackup, setImportingBackup] = useState(false);
  const projectBackupInput = useRef<HTMLInputElement>(null);
  const [savedJobs, setSavedJobs] = useState<LocalJob[]>([]);
  const [invalidSavedJobCount, setInvalidSavedJobCount] = useState(0);
  const currentProjectId = useRef<string | null>(null);
  const currentJobId = useRef<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const uploadAttempt = useRef(0);
  const pendingUploadUrl = useRef<string | null>(null);

  const refreshSavedJobs = async () => {
    try {
      const result = await listLocalJobsWithIssues();
      setSavedJobs(result.jobs);
      setInvalidSavedJobCount(result.invalidCount);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar as análises interrompidas.");
    }
  };

  const refreshSavedProjects = async () => {
    try {
      const result = await listLocalProjectsWithIssues();
      setSavedProjects(result.projects);
      setInvalidSavedProjectCount(result.invalidCount);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível carregar a biblioteca local.");
    }
  };

  useEffect(() => {
    void refreshSavedProjects();
    void refreshSavedJobs();
    let active = true;
    void fetch("/api/test-session", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Não foi possível verificar o acesso privado.");
        return response.json() as Promise<{ enabled?: boolean; authenticated?: boolean }>;
      })
      .then((result) => {
        if (!active) return;
        setPrivateTestStatus(!result.enabled ? "disabled" : result.authenticated ? "ready" : "locked");
      })
      .catch(() => { if (active) setPrivateTestStatus("error"); });
    return () => { active = false; };
  }, []);

  const handleCaptureVisualFrames = async () => {
    if (!currentFile || !duration || visualCaptureProgress || audioCaptureProgress) return;
    const controller = new AbortController();
    visualCaptureAbort.current?.abort();
    visualCaptureAbort.current = controller;
    setVisualCaptureProgress({ done: 0, total: 60 });
    setVisualFrames([]);
    setSceneChanges([]);
    sceneDetectionAbort.current?.abort();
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
      const alignedInput = buildMultimodalAnalysisInput(duration, segments, frames, 2, audioEvidence);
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

  const handleDetectSceneChanges = async () => {
    if (visualFrames.length < 2 || detectingScenes) return;
    const controller = new AbortController();
    sceneDetectionAbort.current?.abort();
    sceneDetectionAbort.current = controller;
    setDetectingScenes(true);
    setSceneDetectionProgress({ done: 0, total: visualFrames.length });
    try {
      const changes = await detectSceneChanges(visualFrames, {
        threshold: 0.22,
        minimumGapSeconds: 1.5,
        signal: controller.signal,
        onProgress: (done, total) => setSceneDetectionProgress({ done, total }),
      });
      if (controller.signal.aborted) return;
      setSceneChanges(changes);
      toast.success(changes.length
        ? `${changes.length} possíveis mudanças de cena encontradas.`
        : "Nenhuma mudança de cena forte foi identificada nesta amostragem.");
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error((error as Error).message || "Não foi possível detectar mudanças de cena.");
    } finally {
      if (sceneDetectionAbort.current === controller) sceneDetectionAbort.current = null;
      setDetectingScenes(false);
      setSceneDetectionProgress(null);
    }
  };

  const handleCaptureAudioEvidence = async () => {
    if (!currentFile || !duration || audioCaptureProgress || visualCaptureProgress) return;
    const controller = new AbortController();
    audioCaptureAbort.current?.abort();
    audioCaptureAbort.current = controller;
    setAudioCaptureProgress({ done: 0, total: 8 });
    setAudioEvidence([]);
    setMultimodalInput(null);
    try {
      const evidence = await captureAudioEvidence(currentFile, duration, {
        maxSamples: 8,
        sampleSeconds: 8,
        maxTotalBytes: 4 * 1024 * 1024,
        signal: controller.signal,
        onProgress: (done, total) => setAudioCaptureProgress({ done, total }),
      });
      if (controller.signal.aborted) return;
      setAudioEvidence(evidence);
      if (visualFrames.length > 0) {
        setMultimodalInput(buildMultimodalAnalysisInput(duration, segments, visualFrames, 2, evidence));
      }
      toast.success(`${evidence.length} amostras de áudio preparadas localmente.`);
    } catch (error) {
      if ((error as Error).name !== "AbortError") toast.error((error as Error).message || "Não foi possível capturar o áudio.");
    } finally {
      if (audioCaptureAbort.current === controller) audioCaptureAbort.current = null;
      setAudioCaptureProgress(null);
    }
  };

  const handlePrivateTestUnlock = async () => {
    if (privateTestBusy || !privateTestKey.trim()) return;
    setPrivateTestBusy(true);
    setPrivateTestError("");
    try {
      const response = await fetch("/api/test-session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ key: privateTestKey }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível liberar o acesso de testes.");
      setPrivateTestKey("");
      setPrivateTestStatus("ready");
      toast.success("Acesso privado liberado neste navegador por até 8 horas.");
    } catch (error) {
      setPrivateTestError((error as Error).message || "Falha ao validar a chave privada.");
    } finally {
      setPrivateTestBusy(false);
    }
  };

  const handlePrivateTestLock = async () => {
    try {
      await fetch("/api/test-session", { method: "DELETE" });
    } finally {
      setPrivateTestStatus("locked");
      setPrivateTestKey("");
      setPrivateTestError("");
    }
  };

  const handleLogin = async () => {
    if (loginBusy) return;
    setLoginBusy(true);
    try {
      const response = await fetch("/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: loginEmail, password: loginPassword }) });
      const payload = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Não foi possível entrar.");
      setLoginPassword("");
      setShowLoginPreview(false);
      toast.success("Login realizado. Sua sessão está protegida neste dispositivo.");
    } catch (error) { toast.error((error as Error).message || "Falha ao entrar."); }
    finally { setLoginBusy(false); }
  };

  const handleSignup = async () => {
    if (loginBusy) return;
    if (loginPassword.length < 8) {
      toast.error("A senha precisa ter pelo menos 8 caracteres.");
      return;
    }
    if (loginPassword !== signupPasswordConfirm) {
      toast.error("As senhas não coincidem.");
      return;
    }
    setLoginBusy(true);
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const payload = await response.json().catch(() => ({})) as { error?: string; confirmationRequired?: boolean };
      if (!response.ok) throw new Error(payload.error || "Não foi possível criar sua conta.");
      setLoginPassword("");
      setSignupPasswordConfirm("");
      if (payload.confirmationRequired) {
        setAuthMode("login");
        toast.success("Cadastro recebido. Confira seu e-mail para confirmar a conta e depois entre.");
      } else {
        setShowLoginPreview(false);
        toast.success("Conta criada e acesso liberado neste dispositivo.");
      }
    } catch (error) {
      toast.error((error as Error).message || "Falha ao criar a conta.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleAnalyzeYouTube = async () => {
    const parsed = parseYouTubeUrl(youtubeUrl);
    if (!parsed || !youtubeConsent || youtubeAnalysisBusy) return;
    setYoutubeAnalysisBusy(true);
    try {
      const response = await fetch("/api/opus-clips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: parsed.canonicalUrl,
          layout: youtubeLayout,
          ...(goal.trim() ? { goal: goal.trim() } : {}),
          minClipSeconds,
          maxClipSeconds,
          consent: true,
        }),
      });
      const created = await response.json().catch(() => ({})) as { ok?: boolean; error?: string; code?: string; projectId?: string };
      if (response.status === 401) {
        toast.warning("Entre na sua conta para gerar os cortes.");
        return;
      }
      if (!response.ok || !created.ok || !created.projectId) {
        throw new Error(created.error || "Não foi possível iniciar a geração dos cortes.");
      }

      toast.info("Vídeo enviado para análise e edição automática. Aguardando os MP4…");
      const startedAt = Date.now();
      let rawClips: Array<Record<string, unknown>> = [];
      while (Date.now() - startedAt < 180_000) {
        const statusResponse = await fetch(`/api/opus-clips?projectId=${encodeURIComponent(created.projectId)}`, {
          headers: { accept: "application/json" },
        });
        const statusPayload = await statusResponse.json().catch(() => ({})) as { ok?: boolean; ready?: boolean; clips?: Array<Record<string, unknown>>; error?: string };
        if (!statusResponse.ok) throw new Error(statusPayload.error || "Não foi possível consultar a geração dos cortes.");
        if (statusPayload.ready && statusPayload.clips?.length) {
          rawClips = statusPayload.clips;
          break;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 5_000));
      }
      if (!rawClips.length) {
        throw new Error("A edição ainda está em processamento. Tente abrir o projeto novamente em instantes; a solicitação não foi descartada.");
      }

      const nextClips: Clip[] = rawClips.flatMap((item, index) => {
        const ranges = Array.isArray(item.timeRanges) && Array.isArray(item.timeRanges[0])
          ? item.timeRanges[0] as unknown[]
          : [];
        const rawStart = Number(ranges[0] ?? 0);
        const rawEnd = Number(ranges[1] ?? item.durationMs ?? 30_000);
        const divisor = rawEnd > 10_000 ? 1000 : 1;
        const clipStart = Math.max(0, rawStart / divisor);
        const clipEnd = Math.max(clipStart + 1, rawEnd / divisor);
        const exportUrl = typeof item.uriForExport === "string" ? item.uriForExport : "";
        if (!exportUrl) return [];
        const scoreValue = Number(item.viralityScore ?? item.score ?? 0);
        const title = typeof item.title === "string" ? item.title : `Corte ${index + 1}`;
        const hook = typeof item.text === "string" ? item.text : typeof item.description === "string" ? item.description : "Corte selecionado e renderizado automaticamente.";
        const hashtags = typeof item.hashtags === "string" ? item.hashtags.split(/\s+/).filter(Boolean) : [];
        return [{
          id: crypto.randomUUID(),
          title,
          hook,
          start: clipStart,
          end: clipEnd,
          score: Number.isFinite(scoreValue) ? scoreValue : 0,
          reason: typeof item.description === "string" ? item.description : "Selecionado e renderizado pelo motor OpusClip.",
          hashtags,
          exportUrl,
        }];
      });
      if (!nextClips.length) throw new Error("O serviço concluiu a análise, mas não retornou arquivos MP4 exportáveis.");

      const sourceDuration = Math.max(...nextClips.map((clip) => clip.end));
      setSrc(null);
      setCurrentFile(null);
      setFileName(`YouTube · ${parsed.videoId}`);
      setDuration(sourceDuration);
      setSegments([]);
      setClips(nextClips);
      const nextActiveId = nextClips[0]?.id ?? null;
      setActiveId(nextActiveId);
      currentProjectId.current = null;
      currentJobId.current = null;
      setPhase({ kind: "results" });
      try {
        const existing = savedProjects.find((project) =>
          project.sourceUrl && parseYouTubeUrl(project.sourceUrl)?.videoId === parsed.videoId
        );
        const projectId = existing?.id ?? createLocalProjectId();
        await saveLocalProject({
          id: projectId,
          name: existing?.name ?? `YouTube · ${parsed.videoId}`,
          fileName: `YouTube · ${parsed.videoId}`,
          sourceType: "youtube",
          sourceUrl: parsed.canonicalUrl,
          duration: sourceDuration,
          goal: goal.trim(),
          segments: [],
          clips: nextClips,
          activeId: nextActiveId,
          updatedAt: Date.now(),
        });
        currentProjectId.current = projectId;
        await refreshSavedProjects();
        toast.success(`${nextClips.length} cortes gerados e MP4s prontos para baixar.`);
      } catch (saveError) {
        toast.warning(`${nextClips.length} cortes gerados, mas não foi possível salvar o projeto: ${(saveError as Error).message}`);
      }
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível gerar os cortes deste vídeo.");
    } finally {
      setYoutubeAnalysisBusy(false);
    }
  };

  const handleSaveProject = async () => {
    if (phase.kind !== "results" || !clips.length) return;
    const parsedYouTube = currentFile ? null : parseYouTubeUrl(youtubeUrl);
    if (!currentFile && !parsedYouTube) return;
    const existingYouTube = parsedYouTube
      ? savedProjects.find((project) => project.sourceUrl && parseYouTubeUrl(project.sourceUrl)?.videoId === parsedYouTube.videoId)
      : undefined;
    const currentSaved = savedProjects.find((project) => project.id === currentProjectId.current);
    const id = currentFile
      ? currentProjectId.current ?? createLocalProjectId()
      : existingYouTube?.id ?? (currentSaved?.sourceType === "youtube" ? currentSaved.id : createLocalProjectId());
    try {
      const snapshot: LocalProject = currentFile
        ? {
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
          }
        : {
            id,
            name: existingYouTube?.name ?? `YouTube · ${parsedYouTube!.videoId}`,
            fileName: fileName || `YouTube · ${parsedYouTube!.videoId}`,
            sourceType: "youtube",
            sourceUrl: parsedYouTube!.canonicalUrl,
            duration,
            goal,
            segments,
            clips,
            activeId,
            updatedAt: Date.now(),
          };
      await saveLocalProject(snapshot);
      currentProjectId.current = id;
      await refreshSavedProjects();
      if (currentJobId.current) {
        try {
          await deleteLocalJob(currentJobId.current);
          currentJobId.current = null;
          await refreshSavedJobs();
        } catch {
          toast.warning("Projeto salvo, mas o ponto de retomada ainda precisa ser removido.");
        }
      }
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
        duration: existing?.duration ?? 0,
        goal,
        segments: existing?.segments ?? [],
        clips: existing?.clips ?? [],
        activeId: existing?.activeId ?? null,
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
      audioCaptureAbort.current?.abort();
      setVisualFrames([]);
      setAudioEvidence([]);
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
        setDuration(project.duration);
        setSegments(project.segments);
        setClips(project.clips);
        setActiveId(project.activeId ?? project.clips[0]?.id ?? null);
        currentProjectId.current = project.id;
        currentJobId.current = null;
        setPhase(project.clips.length ? { kind: "results" } : { kind: "idle" });
        toast.info(project.clips.length
          ? "Análise do YouTube reaberta. A prévia usa o player oficial; para editar e exportar, envie o arquivo original."
          : "Link reaberto. A análise automática do YouTube ainda está em integração.");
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
      currentJobId.current = null;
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

  const handleExportProjectBackup = (project: LocalProject) => {
    try {
      const backup = exportLocalProjectBackup(project);
      const url = URL.createObjectURL(backup);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${project.name.replace(/[^a-z0-9-_]/gi, "-").replace(/-+/g, "-").slice(0, 80) || "projeto"}.corta`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success("Backup do projeto baixado.");
    } catch (error) { toast.error((error as Error).message || "Não foi possível criar o backup."); }
  };

  const handleImportProjectBackup = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setImportingBackup(true);
    try {
      const restored = await importLocalProjectBackup(file);
      const imported: LocalProject = { ...restored, id: createLocalProjectId(), name: `${restored.name} (importado)`.slice(0, 100), updatedAt: Date.now() };
      await saveLocalProject(imported);
      await refreshSavedProjects();
      toast.success("Backup importado como um novo projeto.");
    } catch (error) { toast.error((error as Error).message || "Não foi possível importar o backup."); }
    finally { setImportingBackup(false); input.value = ""; }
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
    audioCaptureAbort.current?.abort();
    if (pendingUploadUrl.current) URL.revokeObjectURL(pendingUploadUrl.current);
  }, []);
  useEffect(() => () => (src ? URL.revokeObjectURL(src) : undefined), [src]);

  const words = useMemo(() => timeWords(segments), [segments]);
  const visualFramePreviews = useMemo(() => visualFrames.map((frame) => ({ ...frame, url: URL.createObjectURL(frame.blob) })), [visualFrames]);
  useEffect(() => () => visualFramePreviews.forEach((frame) => URL.revokeObjectURL(frame.url)), [visualFramePreviews]);
  const active = clips.find((c) => c.id === activeId) ?? clips[0];

  const scrollToProjects = () => {
    if (phase.kind !== "idle") {
      toast.info("Volte à visão geral para acessar sua biblioteca.");
      return;
    }
    document.getElementById("project-library")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const reset = () => {
    uploadAttempt.current += 1;
    abort.current?.abort();
    visualCaptureAbort.current?.abort();
    audioCaptureAbort.current?.abort();
    void refreshSavedJobs();
    setVisualFrames([]);
    setAudioEvidence([]);
    setMultimodalInput(null);
    if (pendingUploadUrl.current) {
      URL.revokeObjectURL(pendingUploadUrl.current);
      pendingUploadUrl.current = null;
    }
    setPhase({ kind: "idle" });
    setSrc(null);
    setCurrentFile(null);
    currentProjectId.current = null;
    currentJobId.current = null;
    setClips([]);
    setSegments([]);
    setActiveId(null);
  };

  const processFile = async (file: File, goalOverride: string | undefined, resumeJob: LocalJob | undefined, lockedJobId: string) => {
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
    audioCaptureAbort.current?.abort();
    setVisualFrames([]);
    setAudioEvidence([]);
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
    const jobId = lockedJobId;
    const jobBase: LocalJob = {
      id: jobId,
      fileName: file.name,
      file,
      duration: dur,
      goal: goalOverride ?? goal.trim(),
      stage: resumeJob?.segments ? "finding" : "transcribing",
      status: "processing",
      segments: resumeJob?.segments,
      completedChunks: resumeJob?.completedChunks ?? [],
      createdAt: resumeJob?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
    };
    let jobSaved = false;
    let currentJob = jobBase;
    currentJobId.current = jobId;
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
        let checkpointQueue = Promise.resolve();
        let checkpointWarningShown = false;
        const completedChunks = [...(resumeJob?.completedChunks ?? [])];
        segs = await transcribeVideo(
          file,
          (p) => setPhase({ kind: "processing", stage: p.phase, done: p.done, total: p.total }),
          controller.signal,
          {
            completedChunks,
            onChunkComplete: (chunk) => {
              checkpointQueue = checkpointQueue.then(async () => {
                const existingIndex = completedChunks.findIndex((item) => item.index === chunk.index);
                if (existingIndex >= 0) completedChunks[existingIndex] = chunk;
                else completedChunks.push(chunk);
                completedChunks.sort((a, b) => a.index - b.index);
                if (!jobSaved) return;
                currentJob = {
                  ...currentJob,
                  stage: "transcribing",
                  completedChunks: [...completedChunks],
                  updatedAt: Date.now(),
                };
                try {
                  await saveLocalJob(currentJob);
                } catch (error) {
                  if (!checkpointWarningShown) {
                    checkpointWarningShown = true;
                    toast.warning((error as Error).message || "Não foi possível salvar todos os blocos concluídos.");
                  }
                }
              });
              return checkpointQueue;
            },
          },
        );
      }
      if (controller.signal.aborted) return;
      if (jobSaved) {
        currentJob = { ...currentJob, stage: "finding", segments: segs, updatedAt: Date.now() };
        try {
          await saveLocalJob(currentJob);
        } catch (error) {
          toast.warning((error as Error).message || "Não foi possível atualizar o ponto de retomada; a análise continuará.");
        }
      }
      setSegments(segs);
      setPhase({ kind: "processing", stage: "finding", done: 0, total: 1 });
      toast.info("Analisando quadros do começo ao fim para entender pessoas, cenas e contexto visual.");
      const visualFramesForSelection = await captureVideoFrames(file, dur, {
        maxFrames: 24,
        maxWidth: 360,
        quality: 0.4,
        maxTotalBytes: 2 * 1024 * 1024,
        signal: controller.signal,
      });
      const visualEvidence = await Promise.all(visualFramesForSelection.map(async (frame) => ({
        time: frame.time,
        imageData: await blobToDataUrl(frame.blob),
      })));
      if (visualEvidence.some((frame) => frame.imageData.length > 450_000)) {
        throw new Error("Um quadro visual ficou acima do limite seguro. Tente um vídeo com resolução menor.");
      }
      const response = await fetch("/api/find-clips", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ duration: dur, segments: segs, visualEvidence, goal: jobBase.goal || undefined, minClipSeconds, maxClipSeconds, maxClips, selectionMode }),
        signal: controller.signal,
      });
      const res = await response.json().catch(() => null) as { ok?: boolean; message?: string; clips?: Clip[]; diagnostic?: { stage?: string; errorType?: string; status?: number; detail?: string } } | null;
      if (controller.signal.aborted) return;
      if (!response.ok || !res?.ok || !Array.isArray(res.clips)) {
        const diagnostic = res?.diagnostic?.stage ? ` [etapa: ${res.diagnostic.stage}; HTTP: ${res.diagnostic.status ?? "n/d"}; tipo: ${res.diagnostic.errorType ?? "unknown"}; detalhe: ${res.diagnostic.detail ?? "indisponível"}]` : "";
        throw new Error(`${res?.message || `Falha na seleção de cortes (HTTP ${response.status}).`}${diagnostic}`);
      }
      if (!res.clips.length) throw new Error("Não foram encontrados cortes nesta tentativa. Você pode retomar a seleção sem reenviar o vídeo.");
      setClips(res.clips);
      const nextActiveId = res.clips[0]?.id ?? null;
      setActiveId(nextActiveId);
      setPhase({ kind: "results" });
      if (jobSaved) {
        currentJob = {
          ...currentJob,
          stage: "reviewing",
          status: "ready",
          segments: segs,
          clips: res.clips,
          activeId: nextActiveId,
          error: undefined,
          updatedAt: Date.now(),
        };
        try {
          await saveLocalJob(currentJob);
          await refreshSavedJobs();
        } catch (error) {
          toast.warning((error as Error).message || "Os cortes foram encontrados, mas não foi possível salvar o ponto de revisão.");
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
      const errorMessage = (e as Error).message || "Algo deu errado.";
      if (errorMessage.toLowerCase().includes("entre na sua conta") || errorMessage.toLowerCase().includes("autenticação")) {
        toast.warning("A transcrição por IA ainda exige uma sessão de servidor. O modo de testes sem conta está em preparação; os recursos locais continuam disponíveis.");
      } else {
        toast.error(errorMessage);
      }
      setPhase({ kind: "idle" });
      setSrc(null);
    }
  };

  const handleFile = async (file: File, goalOverride?: string, resumeJob?: LocalJob) => {
    const lockId = resumeJob?.id ?? createLocalProjectId();
    try {
      await withLocalJobLock(lockId, async () => processFile(file, goalOverride, resumeJob, lockId));
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível iniciar esta análise.");
    }
  };

  const handleResumeJob = async (job: LocalJob) => {
    try {
      setGoal(job.goal);
      if (job.status === "ready" && job.stage === "reviewing" && job.clips && job.segments) {
        uploadAttempt.current += 1;
        abort.current?.abort();
        visualCaptureAbort.current?.abort();
        audioCaptureAbort.current?.abort();
        setVisualFrames([]);
        setAudioEvidence([]);
        setMultimodalInput(null);
        if (pendingUploadUrl.current) {
          URL.revokeObjectURL(pendingUploadUrl.current);
          pendingUploadUrl.current = null;
        }
        const restoredFile = new File([job.file], job.fileName, { type: job.file.type || "video/mp4" });
        const nextUrl = URL.createObjectURL(restoredFile);
        setSrc(nextUrl);
        setCurrentFile(restoredFile);
        setFileName(job.fileName);
        setDuration(job.duration);
        setSegments(job.segments);
        setClips(job.clips);
        setActiveId(job.activeId ?? job.clips[0]?.id ?? null);
        currentProjectId.current = null;
        currentJobId.current = job.id;
        setPhase({ kind: "results" });
        toast.success("Resultados recuperados. Você pode revisar e salvar o projeto.");
        return;
      }
      const restoredFile = new File([job.file], job.fileName, { type: job.file.type || "video/mp4" });
      await handleFile(restoredFile, job.goal, job);
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível retomar esta análise.");
    }
  };

  const handleDeleteJob = async (id: string) => {
    // Do not let the current tab delete a checkpoint while its workers may
    // still be writing completed audio blocks back into IndexedDB.
    if (!canDeleteLocalJob(id, currentJobId.current, phase.kind === "processing")) {
      toast.warning("Esta análise ainda está em andamento. Aguarde ou interrompa o processamento antes de remover o ponto de retomada.");
      return;
    }
    try {
      await withLocalJobLock(id, async () => deleteLocalJob(id));
      await refreshSavedJobs();
      toast.success("Ponto de retomada removido deste dispositivo.");
    } catch (error) {
      toast.error((error as Error).message || "Não foi possível excluir o ponto de retomada.");
    }
  };

  if (privateTestStatus !== "ready") {
    return (
      <main className="login-preview relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
        <div className="login-orb login-orb-one" />
        <div className="login-orb login-orb-two" />
        <section className="login-card relative z-10 w-full max-w-md rounded-[28px] border p-8 shadow-2xl sm:p-10">
          <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
            <LockKeyhole className="size-7" />
          </div>
          <p className="mt-6 text-center text-xs font-bold uppercase tracking-[0.22em] text-primary">Corta AI Studio · Homologação</p>
          <h1 className="mt-3 text-center text-3xl font-extrabold tracking-tight">Acesso privado</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Ambiente de testes exclusivo. Não há cadastro público nem contas de visitantes.</p>
          {privateTestStatus === "checking" ? (
            <p role="status" className="mt-8 text-center text-sm text-muted-foreground">Verificando a configuração segura…</p>
          ) : privateTestStatus === "disabled" ? (
            <p role="alert" className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm leading-relaxed text-muted-foreground">O acesso privado ainda não foi configurado no servidor do preview. Configure <code>CORTA_PRIVATE_TEST_SECRET</code> nas variáveis secretas do ambiente e recarregue esta página.</p>
          ) : (
            <div className="mt-8 space-y-4">
              <label className="block text-sm font-medium">Chave privada de testes
                <Input className="mt-2 h-12 rounded-xl" type="password" autoComplete="current-password" value={privateTestKey} onChange={(event) => { setPrivateTestKey(event.target.value); setPrivateTestError(""); }} placeholder="Digite sua chave privada" disabled={privateTestStatus === "checking"} />
              </label>
              {privateTestError && <p role="alert" className="text-sm text-destructive">{privateTestError}</p>}
              <Button className="h-12 w-full rounded-xl text-sm font-bold" disabled={privateTestBusy || privateTestKey.length < 1} onClick={() => void handlePrivateTestUnlock()}>{privateTestBusy ? "Validando acesso…" : "Entrar no ambiente de testes"} <ArrowRight className="ml-2 size-4" /></Button>
            </div>
          )}
          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Sessão assinada no servidor · cookie HttpOnly · expira em 8 horas</div>
        </section>
      </main>
    );
  }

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
          <h1 className="mt-3 text-center text-3xl font-extrabold tracking-tight">{authMode === "login" ? "Bem-vindo de volta" : "Crie sua conta"}</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">{authMode === "login" ? "Entre para acessar seus projetos e continuar de onde parou." : "Cadastre seu e-mail e uma senha para começar a usar o estúdio."}</p>
          <div className="mt-8 space-y-4">
            <label className="block text-sm font-medium">E-mail<Input className="mt-2 h-12 rounded-xl" type="email" autoComplete="email" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} placeholder="voce@email.com" /></label>
            <label className="block text-sm font-medium">Senha<Input className="mt-2 h-12 rounded-xl" type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} placeholder={authMode === "login" ? "Sua senha" : "Mínimo de 8 caracteres"} /></label>
            {authMode === "signup" && <label className="block text-sm font-medium">Confirmar senha<Input className="mt-2 h-12 rounded-xl" type="password" autoComplete="new-password" value={signupPasswordConfirm} onChange={(event) => setSignupPasswordConfirm(event.target.value)} placeholder="Digite a senha novamente" /></label>}
            <Button className="h-12 w-full rounded-xl text-sm font-bold" disabled={loginBusy || !loginEmail.trim() || !loginPassword || (authMode === "signup" && !signupPasswordConfirm)} onClick={() => void (authMode === "login" ? handleLogin() : handleSignup())}>{loginBusy ? (authMode === "login" ? "Entrando…" : "Criando conta…") : (authMode === "login" ? "Entrar" : "Criar conta")} <ArrowRight className="ml-2 size-4" /></Button>
          </div>
          <p className="mt-5 text-center text-sm text-muted-foreground">{authMode === "login" ? "Ainda não tem uma conta?" : "Já tem uma conta?"} <button type="button" className="font-bold text-primary underline-offset-4 hover:underline" onClick={() => { setAuthMode(authMode === "login" ? "signup" : "login"); setLoginPassword(""); setSignupPasswordConfirm(""); }}>{authMode === "login" ? "Criar conta" : "Fazer login"}</button></p>
          <div className="mt-6 flex items-center justify-center gap-2 text-xs text-muted-foreground"><LockKeyhole className="size-3.5" /> Seus projetos serão privados e protegidos.</div>
          <p className="mt-8 rounded-xl border border-dashed p-3 text-center text-xs text-muted-foreground">Autenticação Supabase · sessão protegida por cookies HttpOnly.</p>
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
          <button className="sidebar-link" onClick={scrollToProjects}><FolderOpen className="size-4" /> Meus projetos</button>
          <button className="sidebar-link" onClick={() => toast.info("Configurações estarão disponíveis em uma próxima etapa.")}><Settings2 className="size-4" /> Configurações</button>
        </div>
        <div className="mt-auto p-4">
          <div className="sidebar-help rounded-2xl p-4">
            <div className="flex size-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><WandSparkles className="size-4" /></div>
            <p className="mt-3 text-sm font-bold">Seu próximo vídeo pode render muito.</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Encontre momentos que merecem virar conteúdo.</p>
          </div>
          <p className="mt-3 px-3 text-xs text-muted-foreground">Modo de testes sem cadastro</p>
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
            <span className="rounded-full border px-3 py-2 text-xs text-muted-foreground">Modo de testes privado</span>
            <Button variant="ghost" size="sm" className="rounded-xl px-2" onClick={() => void handlePrivateTestLock()}>Bloquear acesso</Button>
            {phase.kind === "idle" && <Button variant="ghost" size="sm" className="rounded-xl px-2" onClick={scrollToProjects}><FolderOpen className="mr-1 size-4" /> Biblioteca</Button>}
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
                  <div className="mt-3 rounded-xl border bg-background/60 p-3">
                        <p className="text-xs font-bold">Configurar cortes da IA</p>
                        <div className="mt-3 grid gap-3 sm:grid-cols-2">
                          <label className="text-xs font-medium text-muted-foreground">Duração mínima
                            <select aria-label="Duração mínima dos cortes" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground" value={minClipSeconds} onChange={(event) => setMinClipSeconds(Number(event.target.value))}>
                              {[10, 15, 20, 30, 45, 60].filter((value) => value <= maxClipSeconds).map((value) => <option key={value} value={value}>{value} segundos</option>)}
                            </select>
                          </label>
                          <label className="text-xs font-medium text-muted-foreground">Duração máxima
                            <select aria-label="Duração máxima dos cortes" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground" value={maxClipSeconds} onChange={(event) => setMaxClipSeconds(Number(event.target.value))}>
                              {[15, 20, 30, 45, 60, 75, 90].filter((value) => value >= minClipSeconds).map((value) => <option key={value} value={value}>{value} segundos</option>)}
                            </select>
                          </label>
                          <label className="text-xs font-medium text-muted-foreground">Quantidade máxima
                            <select aria-label="Quantidade máxima de cortes" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground" value={maxClips} onChange={(event) => setMaxClips(Number(event.target.value))}>
                              {[3, 5, 8, 12, 16, 20, 24].map((value) => <option key={value} value={value}>{value} cortes</option>)}
                            </select>
                          </label>
                          <label className="text-xs font-medium text-muted-foreground">Estratégia de seleção
                            <select aria-label="Estratégia de seleção dos cortes" className="mt-1 h-10 w-full rounded-lg border bg-background px-3 text-sm text-foreground" value={selectionMode} onChange={(event) => setSelectionMode(event.target.value as typeof selectionMode)}>
                              <option value="best-moments">Melhores momentos</option>
                              <option value="sequential">Divisão sequencial</option>
                              <option value="hybrid">Híbrida (melhores + cronológica)</option>
                            </select>
                          </label>
                        </div>
                        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">A IA respeitará esses limites e poderá entregar menos cortes quando não encontrar momentos suficientes. O formato vertical/horizontal será aplicado na etapa de edição e renderização.</p>
                      </div>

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
                    {parseYouTubeUrl(youtubeUrl) && <div className="mt-3 overflow-hidden rounded-xl border bg-background"><iframe title="Prévia do vídeo do YouTube" src={parseYouTubeUrl(youtubeUrl)!.embedUrl} className="aspect-video w-full" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen /><p className="px-3 py-2 text-[11px] text-muted-foreground">Prévia do link. O vídeo será processado pelo motor de cortes e renderização conectado ao Corta AI.</p></div>}
                     {parseYouTubeUrl(youtubeUrl) && <div className="mt-3 space-y-3 rounded-xl border bg-background/60 p-3">
                       <label className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground"><input type="checkbox" className="mt-0.5 accent-primary" checked={youtubeConsent} onChange={(event) => setYoutubeConsent(event.target.checked)} /><span>Confirmo que tenho autorização para processar este vídeo e concordo com o envio do link ao OpusClip para gerar e renderizar os cortes.</span></label>
                       <label className="block text-xs font-medium text-muted-foreground">Formato dos MP4</label>
                       <select value={youtubeLayout} onChange={(event) => setYoutubeLayout(event.target.value as "portrait" | "landscape")} className="h-10 w-full rounded-xl border border-input bg-background px-3 text-sm">
                         <option value="portrait">Vertical 9:16</option>
                         <option value="landscape">Horizontal 16:9</option>
                       </select>
                       <Button type="button" className="h-11 w-full rounded-xl" disabled={!youtubeConsent || youtubeAnalysisBusy} onClick={() => void handleAnalyzeYouTube()}><Sparkles className="mr-2 size-4" />{youtubeAnalysisBusy ? "Gerando cortes e MP4…" : "Gerar cortes em MP4"}</Button>
                     </div>}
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

              {invalidSavedJobCount > 0 && <div role="status" className="mt-6 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground">{invalidSavedJobCount} ponto(s) de retomada contêm dados inconsistentes e não foram oferecidos para reabertura. Eles continuam preservados neste navegador; nenhum dado foi apagado automaticamente.</div>}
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
                          <span className="mt-1 block text-xs text-muted-foreground">{job.status === "ready" ? "Resultados prontos para salvar" : job.status === "failed" ? "Falha na análise" : "Análise não concluída"} · {job.stage === "reviewing" ? "revisão dos cortes" : job.stage === "finding" ? "seleção de cortes" : "transcrição/áudio"}</span>
                          {job.completedChunks?.length ? <span className="mt-1 block text-[11px] text-muted-foreground">{job.completedChunks.length} bloco(s) de áudio já processado(s)</span> : null}
                          {job.error && <span className="mt-1 block truncate text-xs text-destructive">{job.error}</span>}
                        </div>
                        <Button size="sm" className="rounded-lg" disabled={!canResumeLocalJob(job.id, currentJobId.current, phase.kind === "processing")} onClick={() => void handleResumeJob(job)}>{job.id === currentJobId.current && phase.kind === "processing" ? "Em andamento" : job.status === "ready" ? "Abrir resultados" : "Retomar"}</Button>
                        <button aria-label={`Excluir análise de ${job.fileName}`} title={currentJobId.current === job.id && phase.kind === "processing" ? "A análise está em andamento" : "Excluir ponto de retomada"} disabled={!canDeleteLocalJob(job.id, currentJobId.current, phase.kind === "processing")} className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive disabled:cursor-not-allowed disabled:opacity-40" onClick={() => void handleDeleteJob(job.id)}><Trash2 className="size-4" /></button>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <section id="project-library" className="mt-9 scroll-mt-6">
                <input ref={projectBackupInput} type="file" accept=".corta,application/x-corta-project" className="hidden" onChange={(event) => void handleImportProjectBackup(event)} />
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">Biblioteca</p><h2 className="mt-1 text-2xl font-extrabold">Meus projetos</h2><p className="mt-1 text-sm text-muted-foreground">{savedProjects.length} projeto(s) salvo(s) neste navegador.</p></div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" className="rounded-lg" onClick={() => projectBackupInput.current?.click()} disabled={importingBackup}>{importingBackup ? "Importando…" : "Importar backup"}</Button>
                    <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground"><HardDrive className="mr-1 inline size-3" /> Armazenamento local</span>
                  </div>
                </div>
                {invalidSavedProjectCount > 0 && <div role="status" className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs leading-relaxed text-muted-foreground">{invalidSavedProjectCount} registro(s) da biblioteca não puderam ser carregados porque contêm dados inconsistentes. Eles continuam preservados neste navegador; nenhum dado foi apagado automaticamente.</div>}
                {savedProjects.length > 0 && <div className="mt-4"><Input aria-label="Pesquisar projetos" placeholder="Pesquisar por nome, arquivo ou link…" value={projectQuery} onChange={(event) => setProjectQuery(event.target.value)} className="max-w-md rounded-xl" /></div>}
                {savedProjects.length === 0 ? <div className="empty-projects mt-4 flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-9 text-center"><div className="flex size-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground"><FolderOpen className="size-6" /></div><h3 className="mt-4 font-bold">Sua biblioteca começa aqui</h3><p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">Quando encontrar seus cortes, salve o projeto para reabri-lo neste mesmo navegador.</p><span className="mt-4 inline-flex items-center gap-1.5 text-[11px] font-semibold text-primary"><LockKeyhole className="size-3.5" /> Seus arquivos não são enviados à nuvem por este recurso</span></div> : filterLocalProjects(savedProjects, projectQuery).length === 0 ? <p className="mt-4 rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">Nenhum projeto corresponde à pesquisa.</p> : <div className="mt-4 grid gap-3 md:grid-cols-2">{filterLocalProjects(savedProjects, projectQuery).map((project) => <div key={project.id} className="studio-panel flex items-center gap-3 rounded-xl p-4"><div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Film className="size-5" /></div><button className="min-w-0 flex-1 text-left" onClick={() => void handleOpenProject(project)}><span className="block truncate text-sm font-semibold">{project.name}</span><span className="mt-1 block text-xs text-muted-foreground">{new Date(project.updatedAt).toLocaleString()} · {project.sourceType === "youtube" || project.sourceUrl ? `Link do YouTube${project.clips.length ? ` · ${project.clips.length} cortes` : ""}` : `${project.clips.length} cortes`}</span><span className="mt-1 block text-[11px] text-muted-foreground">{project.fileName}</span></button><div className="flex shrink-0 items-center gap-1"><button aria-label={`Baixar backup de ${project.name}`} title="Baixar backup" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" onClick={() => handleExportProjectBackup(project)}><Download className="size-4" /></button><button aria-label={`Renomear ${project.name}`} title="Renomear" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" onClick={() => void handleRenameProject(project)}><Pencil className="size-4" /></button><button aria-label={`Duplicar ${project.name}`} title="Duplicar" className="rounded-lg p-2 text-muted-foreground hover:bg-secondary" onClick={() => void handleDuplicateProject(project)}><Copy className="size-4" /></button><button aria-label={`Excluir ${project.name}`} title="Excluir" className="rounded-lg p-2 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" onClick={() => void handleDeleteProject(project.id)}><Trash2 className="size-4" /></button></div></div>)}</div>}
                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">A biblioteca guarda arquivos e metadados somente neste navegador. Use Baixar backup para guardar uma cópia portátil (.corta) e Importar backup para restaurá-la neste ou em outro dispositivo. A sincronização em nuvem ainda não está disponível.</p>
              </section>
            </>
          )}


          {phase.kind === "results" && !src && active && parseYouTubeUrl(youtubeUrl) && <section className="pt-4">
            <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-primary">Análise do YouTube concluída</p>
                <h1 className="mt-2 text-3xl font-extrabold sm:text-4xl"><Sparkles className="mr-2 inline size-7 text-primary" />{clips.length} {clips.length === 1 ? "sugestão de corte" : "sugestões de cortes"}</h1>
                <p className="mt-1 font-mono text-xs text-muted-foreground">{fileName} · {Math.floor(duration / 60)}:{String(Math.floor(duration % 60)).padStart(2, "0")}</p>
              </div>
              <Button variant="outline" className="rounded-xl" onClick={() => void handleSaveProject()}>
                <Save className="mr-2 size-4" /> Salvar projeto
              </Button>
            </div>
            <div className="mb-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                <div className="aspect-video bg-black">
                  {active.exportUrl ? (
                    <video key={active.id} src={active.exportUrl} controls playsInline className="h-full w-full" />
                  ) : (
                    <iframe
                      key={active.id}
                      src={buildYouTubeClipEmbedUrl(youtubeUrl, active.start, active.end)}
                      title={`Prévia do corte: ${active.title}`}
                      className="h-full w-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      referrerPolicy="strict-origin-when-cross-origin"
                      allowFullScreen
                    />
                  )}
                </div>
                <div className="p-4">
                  <p className="text-xs font-bold uppercase tracking-wider text-primary">Corte selecionado</p>
                  <h2 className="mt-1 text-xl font-bold">{active.title}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">{active.hook}</p>
                  <p className="mt-3 font-mono text-xs text-muted-foreground">{active.start.toFixed(1)}s – {active.end.toFixed(1)}s{active.score > 0 ? ` · ${Math.round(active.score)} pontos` : ""}</p>
                </div>
              </div>
              <div className="space-y-3">
                <h2 className="text-sm font-bold">Todos os cortes sugeridos</h2>
                {clips.map((clip, index) => <ClipCard key={clip.id} clip={clip} index={index} active={clip.id === active.id} onSelect={() => setActiveId(clip.id)} />)}
              </div>
            </div>
            <div className="rounded-2xl border border-primary/20 bg-primary/5 p-4 text-sm leading-relaxed text-muted-foreground">
              Os cortes foram processados e renderizados pelo motor conectado. Cada cartão oferece o MP4 final para baixar; a prévia acima reproduz o arquivo renderizado.
            </div>
          </section>}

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
                  <Button variant="outline" className="rounded-xl" onClick={() => void handleCaptureVisualFrames()} disabled={!currentFile || Boolean(audioCaptureProgress)}>
                    <Film className="mr-2 size-4" /> {visualFrames.length ? "Capturar novamente" : "Capturar imagens"}
                  </Button>
                )}
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">Evidências de áudio</p>
                  <p className="text-xs text-muted-foreground">Extrai até 8 trechos WAV curtos no navegador para preparar a análise multimodal. Nenhum áudio é enviado nesta etapa.</p>
                  {audioEvidence.length > 0 && <p className="mt-1 text-[11px] text-muted-foreground">{audioEvidence.length} amostras locais · {(audioEvidence.reduce((sum, item) => sum + item.blob.size, 0) / 1024).toFixed(0)} KiB</p>}
                </div>
                {audioCaptureProgress ? (
                  <Button variant="outline" className="rounded-xl" onClick={() => audioCaptureAbort.current?.abort()}>
                    Cancelar · {audioCaptureProgress.done}/{audioCaptureProgress.total}
                  </Button>
                ) : (
                  <Button variant="outline" className="rounded-xl" onClick={() => void handleCaptureAudioEvidence()} disabled={!currentFile || !duration || Boolean(visualCaptureProgress)}>
                    <Film className="mr-2 size-4" /> {audioEvidence.length ? "Capturar áudio novamente" : "Capturar áudio"}
                  </Button>
                )}
              </div>
              {visualFrames.length > 1 && (
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">Mudanças de cena</p>
                    <p className="text-xs text-muted-foreground">Compara os quadros capturados localmente para sugerir possíveis trocas de plano. É uma heurística visual, não reconhecimento por IA.</p>
                  </div>
                  {detectingScenes ? (
                    <div className="flex items-center gap-2">
                      <span className="text-xs tabular-nums text-muted-foreground">{sceneDetectionProgress?.done ?? 0}/{sceneDetectionProgress?.total ?? visualFrames.length}</span>
                      <Button variant="outline" className="rounded-xl" onClick={() => sceneDetectionAbort.current?.abort()}>
                        Cancelar análise
                      </Button>
                    </div>
                  ) : (
                    <Button variant="outline" className="rounded-xl" onClick={() => void handleDetectSceneChanges()}>
                      <Film className="mr-2 size-4" /> Detectar cenas
                    </Button>
                  )}
                </div>
              )}
              {sceneChanges.length > 0 && (
                <div className="mt-3 rounded-xl border border-border bg-muted/30 p-3">
                  <p className="text-xs font-semibold">{sceneChanges.length} possíveis transições encontradas</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {sceneChanges.map((change) => (
                      <span key={change.index} className="rounded-lg border border-border bg-background px-2 py-1 font-mono text-xs">
                        {Math.floor(change.time / 60)}:{String(Math.floor(change.time % 60)).padStart(2, "0")} · {Math.round(change.score * 100)}%
                      </span>
                    ))}
                  </div>
                </div>
              )}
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
            <div className="flex flex-wrap items-end justify-between gap-3"><div><h1 className="text-3xl font-extrabold sm:text-4xl"><Sparkles className="mr-2 inline size-7 text-primary" />{clips.length} cortes encontrados</h1><p className="mt-1 w-full font-mono text-xs text-muted-foreground">{fileName}</p></div><Button variant="outline" className="rounded-xl" onClick={() => void handleSaveProject()} disabled={!currentFile}><Save className="mr-2 size-4" /> Salvar projeto</Button></div>{currentFile && currentProjectId.current && <ProjectBatchExport projectId={currentProjectId.current} src={src} sourceFile={currentFile} clips={clips} words={words} />}
            <div className="mt-6 grid gap-8 lg:grid-cols-[340px_1fr]"><div className="order-2 space-y-3 lg:order-1">{clips.map((c, i) => <ClipCard key={c.id} clip={c} index={i} active={c.id === active.id} onSelect={() => { setActiveId(c.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} />)}</div><div className="order-1 lg:order-2"><ClipStudio src={src} sourceFile={currentFile} clip={active} words={words} duration={duration} onChange={(next) => setClips((all) => all.map((c) => (c.id === active.id ? next : c)))} onSplit={(at) => { if (clips.length >= MAX_CLIPS) { toast.error(`O limite de ${MAX_CLIPS} cortes por análise foi atingido.`); return; } const parts = splitClipAt(active, at); if (!parts) { toast.error("A divisão exige ao menos 10 segundos por parte e não pode cortar dissoluções, fades de B-roll, curvas ease-in-out ou fades de áudio em andamento."); return; } setClips((all) => [...all.map((c) => c.id === active.id ? parts[0] : c), parts[1]]); setActiveId(parts[0].id); toast.success("Corte dividido em duas partes."); }} onApplyStyleToAll={(style) => { setClips((all) => all.map((clip) => ({ ...clip, captionStyle: { ...style } }))); toast.success("Estilo aplicado a todos os cortes."); }} /></div></div></section>}
        </main>
      </div>
    </div>
  );
}
