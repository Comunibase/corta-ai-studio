import { applyAdjustToAllScenes, buildScenes, clampSpeed, copySceneAdjust, effectiveVideoAdjust, frameDifference, imageFilterCss, normalizeScenes, sceneAtTime, splitScene, updateSceneAdjust, type SceneSegment } from "@/lib/scene-adjust";
import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Camera, Clapperboard, Copy, Download, Expand, Loader2, Mic, Minus, Music2, Pause, Play, Plus, Scissors, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { IMAGE_EFFECTS, effectFilterCss, effectOverlayCss, toggleImageEffect } from "@/lib/video-effects";

import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { getAudioTrackGain, getAudioTrackPosition, getDuckedMusicVolume } from "@/lib/audio-preview"; import { playErrorMessage, previewSeekTarget, shouldRetryPlay, shouldTogglePreviewOnClick } from "@/lib/preview-playback";
import { getActiveCameraAngleId, getCameraTransitionState, validateCameraSwitches } from "@/lib/camera-edit";
import { BROLL_FILE_TYPES, BROLL_MAX_FILE_BYTES, BROLL_MAX_OVERLAYS, BROLL_MAX_TOTAL_BYTES, getActiveBrollOverlayIds, getBrollOpacity, isBrollImageFile } from "@/lib/broll-edit";
import { StockBrollSearch } from "./StockBrollSearch"; import { MotorExportButton } from "./MotorExportButton";import { BrollSuggestions } from "./BrollSuggestions";import { PostingPackage } from "./PostingPackage";import { HookTest } from "./HookTest";import { hookVersionFileName, type HookVariant } from "@/lib/hook-test";import { ProfanityCensor } from "./ProfanityCensor";import { activeProfanityHits, maskCaptionCues, maskTimedWords } from "@/lib/profanity";import { ClipCover } from "./ClipCover";import { NicheTemplates } from "./NicheTemplates";import type { NicheTemplate } from "@/lib/niche-templates";
import { getCropXAtTime } from "@/lib/crop-edit"; import { absoluteToCleanTime, activeCleanupRanges, cleanToAbsoluteTime, cleanupRemovedSeconds, detectKeepRanges, keepRangesDuration, remapCaptionCues, snapToKeepRanges } from "@/lib/cleanup";
import { captionsToSrt } from "@/lib/caption-export";
import { getActiveCaptionWordIndex, getCaptionPopScale } from "@/lib/caption-animation";
import { CAPTION_PRESET_IDS, captionCssForPreset, captionPresetStyle } from "@/lib/caption-presets";
import { adjustCaptionCue, insertCaptionCue, removeCaptionCue, moveCaptionCue, adjustClipEdge, clipTrimWindow, adjustTimedWord, buildCaptionCues, captionCueAt, dedupeTimedWords, formatTime, DEFAULT_CAPTION_STYLE, type CaptionCue, type CaptionStyle, type Clip, type ClipAudioSettings, type ClipFramingMode, type ClipOrientation, type TimedWord, DEFAULT_CLIP_AUDIO_SETTINGS, DEFAULT_CLIP_FRAMING_MODE, DEFAULT_CLIP_ORIENTATION, type ClipBrollOverlay, videoModeFromLegacy, DEFAULT_VIDEO_ADJUST, normalizeVideoAdjust, videoAdjustTransform, type VideoAdjust, applyVideoMode, type VideoMode, SCENE_LAYOUT_OPTIONS, normalizeSceneLayout, HOOK_BACKGROUND_OPTIONS, normalizeHookBackground, hookBackgroundOption } from "@/lib/clips";
import { cancelClipRenderJob, completeClipRenderJob, createClipRenderJob, failClipRenderJob, startClipRenderJob, updateClipRenderProgress, type ClipRenderJob } from "@/lib/clip-render-jobs";
import { loadFaceDetector, disposeFaceDetector } from "@/lib/face-detection";
import { trackFacesInClip, estimateFaceTrackingSamples, type FaceTrackingProgress } from "@/lib/face-tracking-run";

function maxCameraTransitionDuration(switches: NonNullable<Clip["cameraSwitches"]>, at: number, clipEnd: number): number {
  const next = [...switches].filter((item) => item.at > at).sort((a, b) => a.at - b.at)[0];
  return Math.max(0, Math.min(2, Math.floor(((next?.at ?? clipEnd) - at) * 10 + 1e-8) / 10));
}

function TrimEdgeControl({ label, value, min, max, onValue }: { label: string; value: number; min: number; max: number; onValue: (next: number) => void }) { const [draft, setDraft] = useState(value.toFixed(2)); const focusedRef = useRef(false); useEffect(() => { if (!focusedRef.current) setDraft(value.toFixed(2)); }, [value]); const commitDraft = (text: string) => { setDraft(text); const parsed = Number(text.replace(",", ".")); if (Number.isFinite(parsed)) onValue(parsed); }; return (<div className="space-y-2"><div className="flex items-center justify-between gap-2"><span className="text-xs text-muted-foreground">{label}</span><span className="flex items-center gap-1 text-xs text-muted-foreground"><Input aria-label={`${label} em segundos`} type="number" inputMode="decimal" step="0.01" min={min.toFixed(2)} max={max.toFixed(2)} value={draft} onFocus={() => { focusedRef.current = true; }} onBlur={() => { focusedRef.current = false; setDraft(value.toFixed(2)); }} onChange={(event) => commitDraft(event.target.value)} className="h-8 w-24 text-right" />s</span></div><input aria-label={label} type="range" min={min} max={max} step="0.1" value={value} onChange={(event) => onValue(Number(event.target.value))} className="w-full accent-violet-500" /><div className="flex flex-wrap gap-1">{[-1, -0.1, 0.1, 1].map((step) => (<Button key={step} type="button" variant="outline" size="sm" className="h-8 flex-1 px-2 text-xs" aria-label={`${label}: ${step > 0 ? "+" : ""}${step.toLocaleString("pt-BR")}s`} onClick={() => onValue(value + step)}>{step > 0 ? "+" : ""}{step.toLocaleString("pt-BR", { minimumFractionDigits: step % 1 === 0 ? 0 : 1 })}s</Button>))}</div><div className="flex justify-between font-mono text-[11px] text-muted-foreground"><span>{formatTime(min)}</span><span>{formatTime(value)}</span><span>{formatTime(max)}</span></div></div>); } export function ClipStudio({
  src,
  sourceFile,
  clip,
  words,
  duration,
  onChange,
  onSplit,
  onApplyStyleToAll,
  onApplySettingsToAll,
  onApplyTemplateToAll,
  clipCount,
  onOpenSettings,
}: {
  src: string;
  sourceFile?: Blob | null;
  clip: Clip;
  words: TimedWord[];
  duration: number;
  onChange: (clip: Clip) => void;
  onSplit: (at: number) => void;
  onApplyStyleToAll: (style: CaptionStyle) => void;
  onApplySettingsToAll?: (source: Clip) => void;
  onApplyTemplateToAll?: (template: NicheTemplate) => void;
  clipCount?: number;
  onOpenSettings?: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const previewContainer = useRef<HTMLDivElement>(null);   
  const blurredBackgroundVideo = useRef<HTMLVideoElement>(null);
    const syncBlurredBackground = (masterTime?: number, force = false) => {
      const background = blurredBackgroundVideo.current;
      const master = video.current;
      if (!master) return; const secondaries = previewContainer.current ? Array.from(previewContainer.current.querySelectorAll<HTMLVideoElement>('video[data-preview-sync="true"]')) : []; if (background && !secondaries.includes(background)) secondaries.push(background);
      const target = masterTime ?? master.currentTime;
      for (const item of secondaries) { if (item === master) continue; item.playbackRate = master.playbackRate; if (!item.seeking && Number.isFinite(target) && (force || Math.abs(item.currentTime - target) > 0.5)) item.currentTime = target; if (master.paused) { if (!item.paused) item.pause(); } else if (item.paused && item.readyState >= 2) void item.play().catch(() => undefined); }
      if (background && master.paused) background.pause();
      else if (background && background.paused) void background.play().catch(() => undefined);
    };
  
  
  
  const [previewWidth, setPreviewWidth] = useState(400);
  const [confirmApplySettings, setConfirmApplySettings] = useState(false); const [splitHalf, setSplitHalf] = useState<"top" | "bottom">("top"); const updateSplitHalf = (patch: Partial<Clip>) => onChange({ ...clip, ...patch }); const sceneLayout = normalizeSceneLayout(clip.sceneLayout);
    useEffect(() => {
          const element = previewContainer.current;
          if (!element) return;
          const updatePreviewWidth = () => {
                  const width = element.getBoundingClientRect().width;
                  if (width > 0) setPreviewWidth(width);
          };
          updatePreviewWidth();
          const observer = new ResizeObserver(updatePreviewWidth);
          observer.observe(element);
          return () => observer.disconnect();
    }, []);
  const musicPreview = useRef<HTMLAudioElement>(null);
  const narrationPreview = useRef<HTMLAudioElement>(null);
  const cameraAngleRefs = useRef(new Map<string, HTMLVideoElement>());
  const brollRefs = useRef(new Map<string, HTMLVideoElement | HTMLImageElement>());
  const brollOverlaysRef = useRef(clip.brollOverlays ?? []);
  brollOverlaysRef.current = clip.brollOverlays ?? [];
  const [activeBrollIds, setActiveBrollIds] = useState<string[]>([]);
  const brollInput = useRef<HTMLInputElement>(null);
  const cameraAnglesRef = useRef(clip.cameraAngles ?? []);
  cameraAnglesRef.current = clip.cameraAngles ?? [];
  const [activeCameraId, setActiveCameraId] = useState<string | null>(null);
  const [cameraTransition, setCameraTransition] = useState<{ fromId: string | null; toId: string; progress: number } | null>(null);
  const [cameraSwitchAngleId, setCameraSwitchAngleId] = useState("");
  const [cameraTransitionDuration, setCameraTransitionDuration] = useState(0.5);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [playing, setPlaying] = useState(false); const [playError, setPlayError] = useState<string | null>(null); const [trimAnchor, setTrimAnchor] = useState(() => ({ clipId: clip.id, start: clip.start, end: clip.end })); if (trimAnchor.clipId !== clip.id) setTrimAnchor({ clipId: clip.id, start: clip.start, end: clip.end }); const trimWindow = clipTrimWindow(trimAnchor, clip, duration); const [previewPinned, setPreviewPinned] = useState(false); const [previewPlaceholderHeight, setPreviewPlaceholderHeight] = useState(0); const previewSentinelRef = useRef<HTMLDivElement>(null); const previewBarRef = useRef<HTMLDivElement>(null); useEffect(() => { const sentinel = previewSentinelRef.current; if (!sentinel || typeof IntersectionObserver === "undefined") return; const observer = new IntersectionObserver(([entry]) => { if (!entry) return; const shouldPin = !entry.isIntersecting && entry.boundingClientRect.top < 56; if (shouldPin) setPreviewPlaceholderHeight(previewBarRef.current?.offsetHeight ?? 0); setPreviewPinned(shouldPin); }, { rootMargin: "-56px 0px 0px 0px" }); observer.observe(sentinel); return () => observer.disconnect(); }, []);
  const [time, setTime] = useState(clip.start);
  // Mesmo caminho para arquivo local e item baixado do banco: mesmos limites e modelo.
  const addBrollFiles = (files: File[], placement?: { start: number; duration: number }): boolean => {
    if (!files.length) return false;
    const existing = clip.brollOverlays ?? [];
    if (existing.length + files.length > BROLL_MAX_OVERLAYS) { toast.error("Você pode adicionar até 3 inserções B-roll por corte."); return false; }
    const accepted = files.filter((file) => (BROLL_FILE_TYPES as readonly string[]).includes(file.type.toLowerCase()) && file.size > 0 && file.size <= BROLL_MAX_FILE_BYTES).slice(0, BROLL_MAX_OVERLAYS - existing.length);
    if (accepted.length < files.length) toast.error("Use vídeos MP4, WebM ou MOV, ou imagens JPG, PNG ou WebP, de até 100 MB cada.");
    if (!accepted.length) return false;
    const totalBytes = existing.reduce((sum, overlay) => sum + overlay.file.size, 0) + accepted.reduce((sum, file) => sum + file.size, 0);
    if (totalBytes > BROLL_MAX_TOTAL_BYTES) { toast.error("As inserções B-roll podem ocupar até 300 MB por corte."); return false; }
    const start = Math.max(clip.start, Math.min(clip.end - 1, Math.round((placement?.start ?? time) * 10) / 10));
    const added: ClipBrollOverlay[] = accepted.map((file) => ({ id: crypto.randomUUID(), name: file.name, file, start, end: Math.min(clip.end, start + (placement?.duration ?? 5)), sourceOffset: 0, layout: "pip", scale: 35, transitionIn: 0.3, transitionOut: 0.3 }));
    onChange({ ...clip, brollOverlays: [...existing, ...added] });
    return true;
  };
  const [captions, setCaptions] = useState(true);
  const audioSettings = clip.audioSettings ?? DEFAULT_CLIP_AUDIO_SETTINGS;
  const audioEnabled = audioSettings.includeOriginal;
  const originalVolume = audioSettings.originalVolume;
  const originalFadeIn = audioSettings.originalFadeIn ?? 0;
  const originalFadeOut = audioSettings.originalFadeOut ?? 0;
  const backgroundMusic = audioSettings.backgroundMusic ?? null;
  const backgroundMusicName = audioSettings.backgroundMusicName ?? "";
  const backgroundVolume = audioSettings.backgroundVolume;
  const backgroundFadeIn = audioSettings.backgroundFadeIn;
  const backgroundFadeOut = audioSettings.backgroundFadeOut;
  const narrationFile = audioSettings.narration ?? null;
  const narrationName = audioSettings.narrationName ?? "";
  const narrationVolume = audioSettings.narrationVolume;
  const narrationOffset = audioSettings.narrationOffset;
  const narrationFadeIn = audioSettings.narrationFadeIn;
  const narrationFadeOut = audioSettings.narrationFadeOut;
  const duckMusicDuringNarration = audioSettings.duckMusicDuringNarration ?? false;
  const normalizeVolume = audioSettings.normalizeVolume ?? false;
  const updateAudioSettings = (patch: Partial<ClipAudioSettings>) => onChange({ ...clip, audioSettings: { ...audioSettings, ...patch } });
  const narrationInput = useRef<HTMLInputElement>(null);
  const musicInput = useRef<HTMLInputElement>(null);
  const [selectedCueIndex, setSelectedCueIndex] = useState(-1); const [previewCollapsed, setPreviewCollapsed] = useState(false); const [editorTab, setEditorTab] = useState("video"); const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null); const [copiedSceneId, setCopiedSceneId] = useState<string | null>(null); const [detectingScenes, setDetectingScenes] = useState(false); const [premiumOpen, setPremiumOpen] = useState(false); const [sceneMessage, setSceneMessage] = useState("");
  const captionDragRef = useRef<{ index: number; startX: number; width: number; cues: CaptionCue[]; edge: "move" | "start" | "end"; startValue: number } | null>(null);
  const captionDragMovedRef = useRef(false);
  const [narrationDuration, setNarrationDuration] = useState(0);
  const [pendingWordsPerCue, setPendingWordsPerCue] = useState<number | null>(null);
  const captionStyle = clip.captionStyle ?? DEFAULT_CAPTION_STYLE;
  const updateCaptionStyle = (patch: Partial<CaptionStyle>) => onChange({ ...clip, captionStyle: { ...captionStyle, ...patch } });
  const [resolution, setResolution] = useState<720 | 1080>(1080);
  const [orientation, setOrientation] = useState<ClipOrientation>(DEFAULT_CLIP_ORIENTATION);
  const effectiveWords = useMemo(() => clip.wordTimings ?? words
    .filter((word) => word.end > clip.start && word.start < clip.end)
    .map((word) => ({ ...word, start: Math.max(clip.start, word.start), end: Math.min(clip.end, word.end) })),
  [clip.wordTimings, words, clip.start, clip.end]);
  const generatedCues = useMemo(() => buildCaptionCues(effectiveWords, captionStyle.wordsPerCue ?? 3).filter((cue) => cue.end > clip.start && cue.start < clip.end), [effectiveWords, clip.start, clip.end, captionStyle]);
  const captionCues = clip.captions ?? generatedCues; const displayCaptionCues = clip.audioSettings?.censorProfanity ? maskCaptionCues(captionCues, activeProfanityHits(effectiveWords, clip.audioSettings.censorExcluded)) : captionCues; const displayWords = clip.audioSettings?.censorProfanity ? maskTimedWords(effectiveWords, clip.audioSettings.censorExcluded) : effectiveWords;
  const [exporting, setExporting] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const faceTrackingAbort = useRef<AbortController | null>(null);
  const [faceTrackingEnabled, setFaceTrackingEnabled] = useState(false);
  const [faceTrackingRunning, setFaceTrackingRunning] = useState(false);
  const [faceTrackingProgress, setFaceTrackingProgress] = useState<FaceTrackingProgress | null>(null);
  const [faceTrackingSummary, setFaceTrackingSummary] = useState<string | null>(null);
  const [faceTrackingError, setFaceTrackingError] = useState<string | null>(null);
  const [faceTrackingConfirmReplace, setFaceTrackingConfirmReplace] = useState(false);

  useEffect(() => {
    return () => {
      faceTrackingAbort.current?.abort();
      void disposeFaceDetector();
    };
  }, []);

  useEffect(() => {
    abort.current?.abort();
    const v = video.current;
    if (!v) return;
    v.pause();
    const seekToClip = () => {
      if (!Number.isFinite(v.duration) || v.duration <= 0) return;
      v.currentTime = Math.min((previewRanges[0]?.start ?? clip.start), Math.max(0, v.duration - 0.05));
      setTime((previewRanges[0]?.start ?? clip.start));
    };
    if (v.readyState >= HTMLMediaElement.HAVE_METADATA) seekToClip();
    else v.addEventListener("loadedmetadata", seekToClip, { once: true });
    setPlaying(false);
    return () => v.removeEventListener("loadedmetadata", seekToClip);
  }, [src, clip.id, clip.start, clip.end]);

  useEffect(() => {
    if (!video.current) return;
    video.current.volume = getAudioTrackGain(0, clip.end - clip.start, originalFadeIn, originalFadeOut, originalVolume / 100);
    video.current.muted = !audioEnabled;
  }, [originalVolume, originalFadeIn, originalFadeOut, audioEnabled, clip.start, clip.end]);

  const cameraAngleIds = (clip.cameraAngles ?? []).map((angle) => angle.id).join("|");
  const brollIds = (clip.brollOverlays ?? []).map((overlay) => overlay.id).join("|");

  useEffect(() => {
    const angles = cameraAnglesRef.current;
    if (!angles.some((angle) => angle.id === cameraSwitchAngleId)) setCameraSwitchAngleId(angles[0]?.id ?? "");
  }, [cameraAngleIds, cameraSwitchAngleId]);

  useEffect(() => {
    const urls: string[] = [];
    const refs = cameraAngleRefs.current;
    const angles = cameraAnglesRef.current;
    for (const angle of angles) {
      const element = cameraAngleRefs.current.get(angle.id);
      if (!element) continue;
      const url = URL.createObjectURL(angle.file);
      urls.push(url);
      element.src = url;
      element.muted = true;
      element.playsInline = true;
      element.preload = "metadata";
      element.load();
    }
    return () => {
      for (const angle of angles) {
        const element = refs.get(angle.id);
        element?.pause();
        if (element) { element.removeAttribute("src"); element.load(); }
      }
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [cameraAngleIds]);

  useEffect(() => {
    const urls: string[] = [];
    const refs = brollRefs.current;
    const overlays = brollOverlaysRef.current;
    for (const overlay of overlays) {
      const element = refs.get(overlay.id);
      if (!element) continue;
      const url = URL.createObjectURL(overlay.file);
      urls.push(url);
      element.src = url;
      if (element instanceof HTMLVideoElement) {
        element.muted = true;
        element.playsInline = true;
        element.preload = "metadata";
        element.load();
      }
    }
    return () => {
      for (const overlay of overlays) {
        const element = refs.get(overlay.id);
        if (element instanceof HTMLVideoElement) element.pause();
        if (element) { element.removeAttribute("src"); if (element instanceof HTMLVideoElement) element.load(); }
      }
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [brollIds]);

  useEffect(() => {
    const audio = musicPreview.current;
    if (!audio) return;
    if (!backgroundMusic) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    const url = URL.createObjectURL(backgroundMusic);
    audio.src = url;
    audio.load();
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };
  }, [backgroundMusic]);

  useEffect(() => {
    const audio = narrationPreview.current;
    if (!audio) return;
    if (!narrationFile) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      return;
    }
    const url = URL.createObjectURL(narrationFile);
    audio.src = url;
    audio.load();
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
      URL.revokeObjectURL(url);
    };
  }, [narrationFile]);

  const syncPreviewAudio = (videoTime: number) => {
    const elapsed = cleanupRanges ? absoluteToCleanTime(videoTime, previewRanges) : videoTime - clip.start; const audioVideoTime = clip.start + elapsed; const audioDuration = keepRangesDuration(previewRanges);
    const original = video.current;
    if (original) original.volume = getAudioTrackGain(elapsed, audioDuration, originalFadeIn, originalFadeOut, originalVolume / 100);
    const narration = narrationPreview.current;
    const music = musicPreview.current;
    if (music && backgroundMusic && Number.isFinite(music.duration) && music.duration > 0) {
      const position = getAudioTrackPosition(audioVideoTime, clip.start, 0, music.duration, true, audioSettings.backgroundMusicOffset ?? 0);
      if (position !== null) {
        if (Math.abs(music.currentTime - position) > 0.35) music.currentTime = position;
        const narrationActive = !!narration && !!narrationFile && Number.isFinite(narration.duration) && narration.duration > 0 && getAudioTrackPosition(audioVideoTime, clip.start, narrationOffset, narration.duration, false, audioSettings.narrationSourceOffset ?? 0) !== null;
        music.volume = getDuckedMusicVolume(getAudioTrackGain(elapsed, audioDuration, backgroundFadeIn, backgroundFadeOut, backgroundVolume / 100), duckMusicDuringNarration,
        narrationActive);
        if (!video.current?.paused && music.paused) void music.play().catch(() => undefined);
      } else music.pause();
    } else music?.pause();

    if (narration && narrationFile && Number.isFinite(narration.duration) && narration.duration > 0) {
      const position = getAudioTrackPosition(audioVideoTime, clip.start, narrationOffset, narration.duration, false, audioSettings.narrationSourceOffset ?? 0);
      if (position !== null) {
        const sourceOffset = audioSettings.narrationSourceOffset ?? 0;
        const availableDuration = narration.duration - sourceOffset;
        if (Math.abs(narration.currentTime - position) > 0.35) narration.currentTime = position;
        narration.volume = getAudioTrackGain(position - sourceOffset, availableDuration, narrationFadeIn, narrationFadeOut, narrationVolume / 100);
        if (!video.current?.paused && narration.paused) void narration.play().catch(() => undefined);
      } else {
        narration.pause();
        if (elapsed < narrationOffset && narration.currentTime !== 0) narration.currentTime = 0;
      }
    } else narration?.pause();
  };

  useEffect(() => {
    const music = musicPreview.current;
    const narration = narrationPreview.current;
    music?.pause();
    narration?.pause();
    cameraAngleRefs.current.forEach((angle) => angle.pause());
    brollRefs.current.forEach((element) => { if (element instanceof HTMLVideoElement) element.pause(); });
    if (music) music.currentTime = 0;
    if (narration) narration.currentTime = 0;
  }, [clip.id, clip.start, clip.end]);

  useEffect(() => () => abort.current?.abort(), []);

  const syncPreviewBroll = (masterTime: number) => {
    const master = video.current;
    if (!master) return;
    const overlays = brollOverlaysRef.current;
    const requestedIds = new Set(getActiveBrollOverlayIds(overlays, masterTime));
    const visibleIds: string[] = [];
    for (const overlay of overlays) {
      const element = brollRefs.current.get(overlay.id);
      if (!element) continue;
      if (element instanceof HTMLImageElement) { if (requestedIds.has(overlay.id)) visibleIds.push(overlay.id); continue; }
      if (!requestedIds.has(overlay.id)) { element.pause(); continue; }
      if (!Number.isFinite(element.duration) || element.duration <= 0) continue;
      const target = overlay.sourceOffset + (masterTime - overlay.start);
      if (target < 0 || target >= element.duration) { element.pause(); continue; }
      if (Math.abs(element.currentTime - target) > 0.35) element.currentTime = target;
      if (master.paused) element.pause();
      else if (element.paused) void element.play().catch(() => undefined);
      if (element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) visibleIds.push(overlay.id);
    }
    setActiveBrollIds((current) => current.length === visibleIds.length && current.every((id, index) => id === visibleIds[index]) ? current : visibleIds);
  };

  const syncPreviewCameras = (masterTime: number) => {
    const master = video.current;
    if (!master) return;
    const requestedId = getActiveCameraAngleId(clip.cameraSwitches ?? [], masterTime);
    const transition = getCameraTransitionState(clip.cameraSwitches ?? [], masterTime);
    const neededIds = new Set([requestedId, transition?.fromId, transition?.toId].filter((id): id is string => Boolean(id)));
    let visibleId: string | null = null;
    for (const angle of clip.cameraAngles ?? []) {
      const alternate = cameraAngleRefs.current.get(angle.id);
      if (!neededIds.has(angle.id)) { alternate?.pause(); continue; }
      if (!alternate || !Number.isFinite(alternate.duration) || alternate.duration <= 0) continue;
      const target = masterTime + angle.syncOffset;
      if (target < 0 || target >= alternate.duration) { alternate.pause(); continue; }
      if (Math.abs(alternate.currentTime - target) > 0.35) alternate.currentTime = target;
      if (master.paused) alternate.pause();
      else if (alternate.paused) void alternate.play().catch(() => undefined);
      if (angle.id === requestedId && alternate.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) visibleId = angle.id;
    }
    setActiveCameraId((current) => current === visibleId ? current : visibleId);
    setCameraTransition((current) => {
      if (!transition) return current === null ? current : null;
      if (current?.fromId === transition.fromId && current.toId === transition.toId && Math.abs(current.progress - transition.progress) < 0.03) return current;
      return transition;
    });
  };

  const onTime = () => {
    const v = video.current;
    if (!v) return;
    setTime((prev) => (Math.abs(prev - v.currentTime) < 0.1 && !v.paused ? prev : v.currentTime)); if (activeHookSegment && hookIntroRef.current && v.currentTime >= activeHookSegment.end && v.currentTime < clip.end) { hookIntroRef.current = false; previewRangeIndexRef.current = 0; v.currentTime = (previewRanges[0]?.start ?? clip.start); syncBlurredBackground(); return; }
    if (!hookIntroRef.current && cleanupRanges) { const range = previewRanges[previewRangeIndexRef.current]; if (range && v.currentTime >= range.end) { const nextRange = previewRanges[previewRangeIndexRef.current + 1]; if (nextRange) { previewRangeIndexRef.current += 1; v.currentTime = nextRange.start; setTime(nextRange.start); syncPreviewAudio(nextRange.start); syncPreviewCameras(nextRange.start); syncPreviewBroll(nextRange.start); syncBlurredBackground(); return; } } } if (v.currentTime >= (previewRanges.at(-1)?.end ?? clip.end)) {
      v.pause();
      musicPreview.current?.pause(); syncBlurredBackground();
      narrationPreview.current?.pause();
      previewRangeIndexRef.current = 0; v.currentTime = (previewRanges[0]?.start ?? clip.start); syncBlurredBackground();
      setTime((previewRanges[0]?.start ?? clip.start));
      setPlaying(false);
      return;
    }
    syncPreviewAudio(v.currentTime);
    syncPreviewCameras(v.currentTime);
    syncPreviewBroll(v.currentTime); syncBlurredBackground();
  };

  const toggle = () => {
    // Passo 61: play() sincronicamente no gesto do toque, sem seek antes.
    // Seek so quando necessario (fora do trecho ou intro do gancho); nesse
    // caso o play sai no evento seeked, ainda dentro da ativacao transitoria
    // do toque, com fallback curto. O estado playing vem so dos eventos
    // reais (onPlay/onPause/onError); erro volta para Assistir e AbortError
    // transitorio nao mostra toast. Retry automatico uma vez.
    const v = video.current;
    if (!v) return;
    if (!v.paused) {
      v.pause();
      musicPreview.current?.pause(); syncBlurredBackground();
      narrationPreview.current?.pause();
      cameraAngleRefs.current.forEach((angle) => angle.pause());
      brollRefs.current.forEach((element) => { if (element instanceof HTMLVideoElement) element.pause(); });
      return;
    }
    let seekTarget: number | null = null;
    let seekKind: "hook" | "restart" | "snap" | null = null;
    if (activeHookSegment && !hookIntroRef.current && v.currentTime <= (previewRanges[0]?.start ?? clip.start) + 0.05) {
      seekTarget = activeHookSegment.start;
      seekKind = "hook";
    } else if (previewSeekTarget(v.currentTime, clip.start, previewRanges[previewRanges.length - 1]?.end ?? clip.end) !== null) {
      seekTarget = previewRanges[0]?.start ?? clip.start;
      seekKind = "restart";
    } else if (cleanupRanges) {
      const snapped = snapToKeepRanges(v.currentTime, previewRanges);
      if (snapped) {
        previewRangeIndexRef.current = snapped.index;
        if (snapped.time > v.currentTime + 0.05) {
          seekTarget = snapped.time;
          seekKind = "snap";
        }
      }
    }
    const startPlayback = () => {
      let firstPlay: Promise<void>;
      try {
        firstPlay = v.play();
      } catch (error) {
        firstPlay = Promise.reject(error);
      }
      firstPlay
        .catch((error) => {
          if (!shouldRetryPlay((error as { name?: string })?.name, false)) throw error;
          return v.play();
        })
        .then(() => {
          setPlayError(null);
          syncPreviewAudio(v.currentTime);
          syncPreviewCameras(v.currentTime);
          syncPreviewBroll(v.currentTime);
          syncBlurredBackground();
        })
        .catch((error) => {
          setPlaying(!v.paused);
          const errorName = (error as { name?: string })?.name;
          if (errorName === "AbortError") {
            setPlayError(null);
            return;
          }
          setPlayError(playErrorMessage(v.error ? "NotSupportedError" : (errorName ?? "NotAllowedError")));
          toast.error(v.error ? "O v\u00eddeo ainda n\u00e3o carregou. Aguarde um instante e toque em Assistir novamente." : playErrorMessage(errorName ?? "NotAllowedError"));
        });
    };
    if (seekTarget === null || Math.abs(seekTarget - v.currentTime) <= 0.05) {
      if (seekKind === "hook") hookIntroRef.current = true;
      if (seekKind === "restart") previewRangeIndexRef.current = 0;
      startPlayback();
      return;
    }
    let started = false;
    const startAfterSeek = () => {
      if (started) return;
      started = true;
      v.removeEventListener("seeked", startAfterSeek);
      if (!v.paused) return;
      if (seekKind === "hook") hookIntroRef.current = true;
      if (seekKind === "restart") previewRangeIndexRef.current = 0;
      startPlayback();
    };
    v.addEventListener("seeked", startAfterSeek, { once: true });
    v.currentTime = seekTarget;
    window.setTimeout(startAfterSeek, 700);
  };
  const handlePreviewClick = (event: { target: EventTarget | null }) => { const target = event.target instanceof Element ? event.target : null; const shouldToggle = shouldTogglePreviewOnClick({ suppressClick: suppressPreviewClickRef.current, targetButtonLabel: target?.closest("button")?.getAttribute("aria-label") ?? null, targetIsFormControl: Boolean(target?.closest("input, select, textarea")) }); suppressPreviewClickRef.current = false; if (shouldToggle) void toggle(); }; const handlePreviewPause = () => { setPlaying(false); musicPreview.current?.pause(); syncBlurredBackground(); narrationPreview.current?.pause(); cameraAngleRefs.current.forEach((angle) => angle.pause()); brollRefs.current.forEach((element) => { if (element instanceof HTMLVideoElement) element.pause(); }); }; const applyTrimEdge = (edge: "start" | "end", nextValue: number) => { const next = adjustClipEdge(clip, edge, nextValue - clip[edge], duration); if (next === clip) return; onChange(next); seekWithinClip(edge === "start" ? next.start : Math.max(next.start, next.end - 0.1)); }; const nudge = (edge: "start" | "end", delta: number) => {
    const next = adjustClipEdge(clip, edge, delta, duration);
    if (next === clip) {
      toast.error("O aparo não pode atravessar uma dissolução, um fade de B-roll ou uma curva ease-in-out em andamento.");
      return;
    }
    onChange(next);
  };

  const seekWithinClip = (nextTime: number) => { hookIntroRef.current = false;
    const clamped = Math.max(clip.start, Math.min(clip.end, nextTime)); let next = clamped; if (cleanupRanges) { const lastRange = previewRanges[previewRanges.length - 1]; if (clamped >= (lastRange?.end ?? clip.end)) { previewRangeIndexRef.current = previewRanges.length - 1; next = Math.max((lastRange?.start ?? clip.start), (lastRange?.end ?? clip.end) - 0.01); } else { const snapped = snapToKeepRanges(clamped, previewRanges); if (snapped) { previewRangeIndexRef.current = snapped.index; next = snapped.time; } } }
    if (video.current) video.current.currentTime = next;
    setTime(next);
    syncPreviewAudio(next);
    syncPreviewCameras(next);
    syncPreviewBroll(next); syncBlurredBackground();
  };

  const caption = useMemo(() => (captions ? captionCueAt(displayCaptionCues, time) : ""), [captions, displayCaptionCues, time]);
  const showHook = clip.hookEnabled !== false && (clip.hook ?? "").trim().length > 0; const activeHookSegment = clip.hookSegmentEnabled === true && clip.hookSegment ? clip.hookSegment : null; const hookIntroRef = useRef(false);
  const inHookIntro = Boolean(activeHookSegment && hookIntroRef.current); const previewRangeIndexRef = useRef(0); const [markNext, setMarkNext] = useState<"start" | "end">("start");
  const markWord = (w: { start: number; end: number }) => { if (markNext === "start") { onChange({ ...clip, start: w.start }); setMarkNext("end"); } else { onChange({ ...clip, end: w.end }); setMarkNext("start"); } };
  const [hookSegmentLoading, setHookSegmentLoading] = useState(false); const [hookSegmentError, setHookSegmentError] = useState<string | null>(null); const suggestHookSegment = async () => { if (hookSegmentLoading) return; const phrases: { text: string; start: number; end: number }[] = []; for (const word of effectiveWords) { if (word.start < clip.start || word.end > clip.end) continue; const last = phrases[phrases.length - 1]; if (last && word.start - last.end <= 0.8) { last.text = `${last.text} ${word.word}`.trim(); last.end = word.end; } else phrases.push({ text: word.word, start: word.start, end: word.end }); } if (!phrases.length) return; setHookSegmentLoading(true); setHookSegmentError(null); try { const response = await fetch("/api/hook-segment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: clip.title, clipStart: clip.start, clipEnd: clip.end, phrases }) }); const data = (await response.json().catch(() => null)) as { ok?: boolean; hookSegment?: { start: number; end: number }; message?: string } | null; if (!response.ok || !data?.ok || !data.hookSegment) { setHookSegmentError(data?.message ?? "Não foi possível achar o trecho gancho agora. Tente de novo."); return; } onChange({ ...clip, hookSegment: data.hookSegment, hookSegmentEnabled: true }); } catch { setHookSegmentError("Não foi possível achar o trecho gancho agora. Verifique a conexão e tente de novo."); } finally { setHookSegmentLoading(false); } };   const [hookPhraseLoading, setHookPhraseLoading] = useState(false);   const [hookPhraseError, setHookPhraseError] = useState<string | null>(null);   const suggestHookPhrase = async () => {     const transcript = effectiveWords.map((word) => word.word).join(" ").trim();     if (!transcript || hookPhraseLoading) return;     setHookPhraseLoading(true);     setHookPhraseError(null);     try {       const response = await fetch("/api/hook-phrase", {         method: "POST",         headers: { "content-type": "application/json" },         body: JSON.stringify({ transcript, title: clip.title }),       });       const data = (await response.json().catch(() => null)) as { ok?: boolean; hookPhrase?: string; message?: string } | null;       if (!response.ok || !data?.ok || !data.hookPhrase) {         setHookPhraseError(data?.message ?? "Não foi possível sugerir o gancho agora. Tente de novo.");         return;       }       onChange({ ...clip, hook: data.hookPhrase, hookEnabled: true });     } catch {       setHookPhraseError("Não foi possível sugerir o gancho agora. Verifique a conexão e tente de novo.");     } finally {       setHookPhraseLoading(false);     }   }; const previewCaptionPositionY = showHook && captionStyle.positionY < 30 ? 32 : captionStyle.positionY;
  const cleanupRemoveFillers = clip.cleanup?.removeFillers ?? true; const detectedKeepRanges = useMemo(() => detectKeepRanges(effectiveWords, clip.start, clip.end, { removeFillers: cleanupRemoveFillers }), [effectiveWords, clip.start, clip.end, cleanupRemoveFillers]); const cleanupRanges = activeCleanupRanges(clip.cleanup, clip.start, clip.end); const previewRanges = cleanupRanges ?? [{ start: clip.start, end: clip.end }]; const cleanupRemoved = cleanupRemovedSeconds(clip.start, clip.end, cleanupRanges ?? detectedKeepRanges); const previewDuration = (activeHookSegment ? activeHookSegment.end - activeHookSegment.start : 0) + keepRangesDuration(previewRanges); const previewElapsed = hookIntroRef.current && activeHookSegment ? Math.min(activeHookSegment.end - activeHookSegment.start, Math.max(0, time - activeHookSegment.start)) : time <= clip.start + 0.05 ? 0 : (activeHookSegment ? activeHookSegment.end - activeHookSegment.start : 0) + absoluteToCleanTime(time, previewRanges); const showCaptionSample = captions && !playing && !caption;
  const previewCaptionText = showCaptionSample ? "SEU TEXTO AQUI" : caption;
  const activeCaptionCue = displayCaptionCues.find((cue) => time >= cue.start && time < cue.end);
  const captionWordsForCue = activeCaptionCue ? displayWords.filter((word) => word.start >= activeCaptionCue.start && word.end <= activeCaptionCue.end) : [];
  const captionWordsMatch = !!activeCaptionCue && captionWordsForCue.map((word) => word.word).join(" ").trim().replace(/\s+/g, " ").toLowerCase() === activeCaptionCue.text.trim().replace(/\s+/g, " ").toLowerCase();
  const activeCaptionWordIndex = captionWordsMatch ? getActiveCaptionWordIndex(captionWordsForCue, time) : -1;
  const captionPopScale = captionStyle.animation === "pop" && activeCaptionCue ? getCaptionPopScale(activeCaptionCue.start, time) : 1;

  const beginCaptionDrag = (event: React.PointerEvent<HTMLButtonElement>, index: number) => {
    const bounds = event.currentTarget.parentElement?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || event.button !== 0) return;
    const edgeTarget = (event.target as HTMLElement).closest<HTMLElement>("[data-caption-edge]");
    const edgeValue = edgeTarget?.getAttribute("data-caption-edge");
    const edge = edgeValue === "start" || edgeValue === "end" ? edgeValue : "move";
    const cue = captionCues[index];
    if (!cue) return;
    captionDragRef.current = { index, startX: event.clientX, width: bounds.width, cues: captionCues, edge, startValue: edge === "start" ? cue.start : cue.end };
    captionDragMovedRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const updateCaptionDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = captionDragRef.current;
    if (!drag || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const delta = (event.clientX - drag.startX) / drag.width * clipDuration;
    if (Math.abs(event.clientX - drag.startX) > 2) captionDragMovedRef.current = true;
    if (!captionDragMovedRef.current) return;
    const updated = drag.edge === "move"
      ? moveCaptionCue(drag.cues, drag.index, delta, clip.start, clip.end)
      : adjustCaptionCue(drag.cues, drag.index, drag.edge, drag.startValue + delta, clip.start, clip.end);
    onChange({ ...clip, captions: updated });
  };
  const endCaptionDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    captionDragRef.current = null;
  };

  const editCaptionTiming = (index: number, edge: "start" | "end", value: number) => {
    onChange({ ...clip, captions: adjustCaptionCue(captionCues, index, edge, value, clip.start, clip.end) });
  };

  const editCaption = (index: number, text: string) => {
    const next = [...captionCues];
    const cue = next[index];
    if (cue) next[index] = { ...cue, text };
    onChange({ ...clip, captions: next });
  };
  const restoreSpokenCaption = (index: number) => {
    const cue = captionCues[index];
    if (!cue) return;
    const cueWords = effectiveWords.filter((word) => word.start >= cue.start && word.end <= cue.end);
    const spoken = cueWords.map((word) => word.word).join(" ");
    if (spoken) editCaption(index, spoken);
  };

  const applyWordsPerCue = (value: number) => {
    const nextStyle = { ...captionStyle, wordsPerCue: value };
    const rebuilt = buildCaptionCues(effectiveWords, value).filter((cue) => cue.end > clip.start && cue.start < clip.end);
    onChange({ ...clip, captionStyle: nextStyle, captions: rebuilt });
    setPendingWordsPerCue(null);
  };
  const cropKeyframes = clip.cropKeyframes ?? [];
  const cropBase = clip.cropX ?? 50;
  const framingMode = clip.framingMode ?? DEFAULT_CLIP_FRAMING_MODE;
  const isFullComposition = framingMode === "full";
  const videoMode = videoModeFromLegacy(clip);
  const videoAdjust = normalizeVideoAdjust(clip.videoAdjust); const scenes = normalizeScenes(clip.scenes, clip.start, clip.end, videoAdjust); const activeScene = scenes.find((scene) => scene.id === selectedSceneId) ?? sceneAtTime(scenes, time) ?? scenes[0]; const effectiveAdjust = effectiveVideoAdjust(videoAdjust, activeScene); const updateScenes = (next: SceneSegment[]) => onChange({ ...clip, scenes: next }); const updateActiveScene = (patch: Partial<SceneSegment>) => { if (!activeScene) return; const nextScenes = updateSceneAdjust(scenes, activeScene.id, patch); const merged = nextScenes.find((scene) => scene.id === activeScene.id) ?? activeScene; onChange({ ...clip, cropX: Math.min(100, Math.max(0, 50 + merged.offsetX)), scenes: nextScenes, videoAdjust: normalizeVideoAdjust({ ...videoAdjust, offsetX: merged.offsetX, offsetY: merged.offsetY, zoom: merged.zoom }) }); }; useEffect(() => { if (video.current) video.current.playbackRate = clampSpeed(videoAdjust.speed); }, [videoAdjust.speed]); const detectScenes = async () => { setDetectingScenes(true); setSceneMessage("Analisando quadros do corte…"); try { const probe = document.createElement("video"); probe.muted = true; probe.preload = "auto"; probe.src = src; await new Promise<void>((resolve, reject) => { probe.onloadedmetadata = () => resolve(); probe.onerror = () => reject(new Error("video")); }); const canvas = document.createElement("canvas"); canvas.width = 48; canvas.height = 27; const context = canvas.getContext("2d", { willReadFrequently: true }); if (!context) throw new Error("canvas"); const duration = Math.max(0, clip.end - clip.start); const step = Math.max(1, duration / 45); let checkedFrames = 0; const totalFrames = Math.max(1, Math.ceil(duration / step) + 1); const boundaries: number[] = []; let previous: Uint8ClampedArray | null = null; for (let offset = 0; offset <= duration; offset += step) { checkedFrames += 1; setSceneMessage(`Analisando quadros do corte… ${checkedFrames} de ${totalFrames}`); const at = Math.min(clip.end - 0.05, clip.start + offset); await new Promise<void>((resolve) => { probe.onseeked = () => resolve(); probe.currentTime = at; }); context.drawImage(probe, 0, 0, 48, 27); const frame = context.getImageData(0, 0, 48, 27).data; if (previous && frameDifference(previous, frame) > 0.22 && at - (boundaries.at(-1) ?? clip.start) >= 1.2 && clip.end - at >= 1.2) boundaries.push(at); previous = new Uint8ClampedArray(frame); } const next = buildScenes(clip.start, clip.end, boundaries, videoAdjust, scenes); updateScenes(next); setSelectedSceneId(sceneAtTime(next, time)?.id ?? next[0]?.id ?? null); setSceneMessage(next.length > 1 ? `${next.length} cenas encontradas. Ajuste cada uma na lista.` : "Nenhuma mudança forte de quadro encontrada; divida manualmente se precisar."); } catch { setSceneMessage("Não foi possível detectar agora. Você ainda pode dividir manualmente."); } finally { setDetectingScenes(false); } };
  const updateVideoAdjust = (patch: Partial<VideoAdjust>) => { const nextAdjust = normalizeVideoAdjust({ ...videoAdjust, ...patch }); const scenePatch: Partial<SceneSegment> = {}; if (patch.offsetX !== undefined) scenePatch.offsetX = nextAdjust.offsetX; if (patch.offsetY !== undefined) scenePatch.offsetY = nextAdjust.offsetY; if (patch.zoom !== undefined) scenePatch.zoom = nextAdjust.zoom; onChange({ ...clip, cropX: Math.min(100, Math.max(0, 50 + nextAdjust.offsetX)), videoAdjust: nextAdjust, scenes: activeScene && Object.keys(scenePatch).length ? updateSceneAdjust(scenes, activeScene.id, scenePatch) : scenes }); };
  const previewDragRef = useRef<{ pointerId: number; startX: number; startY: number; offsetX: number; offsetY: number; moved: boolean; half: "top" | "bottom" } | null>(null);
  const suppressPreviewClickRef = useRef(false);
  const beginPreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const button = (event.target as HTMLElement).closest("button");
    if (button && button.getAttribute("aria-label") !== "Reproduzir") return;
    const rect = event.currentTarget.getBoundingClientRect();
    const touchedHalf = sceneLayout === "dividida" ? (event.clientY - rect.top < rect.height / 2 ? "top" : "bottom") : splitHalf;
    if (sceneLayout === "dividida") setSplitHalf(touchedHalf);
    previewDragRef.current = { half: touchedHalf, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, offsetX: sceneLayout === "dividida" ? (touchedHalf === "top" ? clip.splitTopOffsetX ?? 0 : clip.splitBottomOffsetX ?? 0) : effectiveAdjust.offsetX, offsetY: sceneLayout === "dividida" ? (splitHalf === "top" ? clip.splitTopOffsetY ?? 0 : clip.splitBottomOffsetY ?? 0) : effectiveAdjust.offsetY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const updatePreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved || rect.width === 0 || rect.height === 0) return;
    const nextX = Math.max(-50, Math.min(50, drag.offsetX + (dx / rect.width) * 100)); const nextY = Math.max(-50, Math.min(50, drag.offsetY + (dy / rect.height) * 100)); if (sceneLayout === "dividida") updateSplitHalf(drag.half === "top" ? { splitTopOffsetX: nextX, splitTopOffsetY: nextY } : { splitBottomOffsetX: nextX, splitBottomOffsetY: nextY }); else updateVideoAdjust({ offsetX: nextX, offsetY: nextY });
  };
  const endPreviewDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = previewDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    previewDragRef.current = null;
    if (drag.moved) {
      suppressPreviewClickRef.current = true;
      window.setTimeout(() => { suppressPreviewClickRef.current = false; }, 350);
    }
  };
  const blurredBackgroundActive = videoMode === "blurred" && orientation === "vertical";
  const cropX = getCropXAtTime(cropKeyframes, time, cropBase, clip.start);

  const faceTrackingAvailable =
    videoMode === "cropped" && framingMode === "focus" && orientation === "vertical" && Boolean(sourceFile);
  const faceTrackingDisabledReason = faceTrackingAvailable
    ? null
    : videoMode !== "cropped" ? "Disponível no modo Recortado" : "Disponível só em modo focus, formato vertical e com arquivo local.";
  const estimatedFaceTrackingSamples = estimateFaceTrackingSamples(clip.start, clip.end, (navigator.hardwareConcurrency ?? 8) <= 4 ? 1 : 0.5);

  const handleFaceTrackingToggle = (checked: boolean) => {
    if (!checked) {
      setFaceTrackingEnabled(false);
      setFaceTrackingConfirmReplace(false);
      return;
    }
    if (cropKeyframes.length > 0) {
      setFaceTrackingConfirmReplace(true);
      return;
    }
    setFaceTrackingEnabled(true);
  };

  const runFaceTracking = async () => {
    if (!sourceFile || faceTrackingRunning) return;
    const controller = new AbortController();
    faceTrackingAbort.current = controller;
    setFaceTrackingRunning(true);
    setFaceTrackingError(null);
    setFaceTrackingSummary(null);
    setFaceTrackingProgress(null);
    try {
      await loadFaceDetector();
    } catch {
      setFaceTrackingError("Não consegui carregar o detector de rosto neste navegador.");
      setFaceTrackingRunning(false);
      return;
    }
    try {
      const result = await trackFacesInClip({
        sourceFile,
        start: clip.start,
        end: clip.end,
        lightMode: (navigator.hardwareConcurrency ?? 8) <= 4,
        signal: controller.signal,
        onProgress: setFaceTrackingProgress,
      });
      onChange({ ...clip, framingMode: "focus", cropKeyframes: result.keyframes });
      const withFacePercent =
        result.stats.samples > 0
          ? Math.round((result.stats.withFace / result.stats.samples) * 100)
          : 0;
      setFaceTrackingSummary(
        result.stats.samples +
          " amostras · " +
          withFacePercent +
          "% com rosto · " +
          result.stats.keyframes +
          " keyframes · " +
          (result.stats.durationMs / 1000).toFixed(1) +
          " s",
      );
    } catch (error) {
      if (controller.signal.aborted) {
        setFaceTrackingProgress(null);
        return;
      }
      if (
        error instanceof Error &&
        error.message === "Não encontrei rosto neste corte — mantive o enquadramento atual."
      ) {
        setFaceTrackingError("Não encontrei rosto neste corte — mantive o enquadramento atual.");
      } else {
        toast.error(error instanceof Error ? error.message : "Não consegui gerar o seguimento de rosto.");
      }
    } finally {
      setFaceTrackingRunning(false);
    }
  };

  const cancelFaceTracking = () => {
    faceTrackingAbort.current?.abort();
  };
  const clipDuration = Math.max(0.1, clip.end - clip.start);
  const progress = Math.min(1, Math.max(0, previewElapsed / previewDuration));
         
  const runExport = async (hookVersion?: { variant: HookVariant; phrase: string }): Promise<boolean> => {
    const controller = new AbortController();
    abort.current = controller;
    const now = Date.now();
    let renderJob: ClipRenderJob = createClipRenderJob({
      id: `render-${clip.id}-${now}`,
      projectId: "local-editor",
      clipId: clip.id,
      now,
    });
    renderJob = startClipRenderJob(renderJob, now);
    setExporting(0);
    video.current?.pause();
    musicPreview.current?.pause(); syncBlurredBackground();
    narrationPreview.current?.pause();
    setPlaying(false);
    try {
      const { exportClip, createExportFileName } = await import("@/lib/export-clip");
      const rendered = await exportClip({
        src,
        sourceBlob: sourceFile ?? null,
        start: clip.start,
        end: clip.end,
        cropX: cropBase,
        captionCues,
        timedWords: effectiveWords,
        captions,
        includeAudio: audioEnabled,
        originalVolume,
        originalFadeIn,
        originalFadeOut,
        backgroundMusic,
        backgroundMusicOffset: audioSettings.backgroundMusicOffset ?? 0,
        backgroundVolume,
        narration: narrationFile,
        narrationSourceOffset: audioSettings.narrationSourceOffset ?? 0,
        narrationVolume,
        narrationStartOffset: narrationOffset,
        backgroundFadeIn,
        backgroundFadeOut,
        narrationFadeIn,
        narrationFadeOut,
        duckMusicDuringNarration,
        normalizeVolume, censorProfanity: audioSettings.censorProfanity, censorMode: audioSettings.censorMode, censorExcluded: audioSettings.censorExcluded,
        onWarning: (message) => toast.warning(message),
        cameraAngles: clip.cameraAngles,
        cameraSwitches: clip.cameraSwitches,
        brollOverlays: clip.brollOverlays, videoMode, sceneLayout: clip.sceneLayout, splitTopOffsetX: clip.splitTopOffsetX, splitTopOffsetY: clip.splitTopOffsetY, splitTopZoom: clip.splitTopZoom, splitBottomOffsetX: clip.splitBottomOffsetX, splitBottomOffsetY: clip.splitBottomOffsetY, splitBottomZoom: clip.splitBottomZoom, sceneTitle: clip.sceneTitle ?? clip.title, videoAdjust, scenes,
        cropKeyframes,
        framingMode,
        orientation,
        captionStyle, hook: hookVersion?.phrase ?? clip.hook, hookBackground: clip.hookBackground, hookEnabled: hookVersion ? true : clip.hookEnabled, hookSegment: activeHookSegment ?? undefined, hookEffect: clip.hookEffect, brandText: clip.brandText, cleanup: clip.cleanup,
        resolution,
        signal: controller.signal,
        onProgress: (p) => {
          const percent = Math.min(99, Math.max(0, p * 100));
          renderJob = updateClipRenderProgress(renderJob, Math.max(renderJob.progress, percent));
          setExporting(p);
        },
      });
      const { ensureMp4Export } = await import("@/lib/ensure-mp4-export");
      const blob = await ensureMp4Export(rendered.blob, {
        signal: controller.signal,
        onProgress: (progress) => {
          const percent = Math.min(99, Math.max(renderJob.progress, 90 + progress * 9));
          renderJob = updateClipRenderProgress(renderJob, percent);
          setExporting(percent / 100);
        },
      });
      const ext = "mp4";
      const mimeType = blob.type.split(";")[0]?.trim().toLowerCase();
      if (mimeType !== "video/mp4") {
        throw new Error("A exportação não foi finalizada em MP4. O arquivo não será entregue com uma extensão incorreta.");
      }
      const extension = "mp4";
      renderJob = completeClipRenderJob(renderJob, {
        blob,
        mimeType,
        extension,
      });
      const url = URL.createObjectURL(renderJob.output!.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = hookVersion ? hookVersionFileName(createExportFileName(clip.title, ext), hookVersion.variant) : createExportFileName(clip.title, ext);
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
      // Keep the object URL alive long enough for slower Android download
      // managers to begin reading larger exported video blobs.
      window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
      toast.success(hookVersion ? `Versão ${hookVersion.variant.toUpperCase()} exportada!` : "Corte exportado!");return true;
    } catch (e) {
      const error = e instanceof Error ? e : new Error("Falha ao exportar");
      try {
        renderJob = error.name === "AbortError"
          ? cancelClipRenderJob(renderJob)
          : failClipRenderJob(renderJob, error.message);
      } catch {
        // Preserve the original export error if lifecycle validation also fails.
      }
      if (error.name !== "AbortError") toast.error(error.message || "Falha ao exportar");return false;
    } finally {
      setExporting(null);
      abort.current = null;
    }
  };

  const downloadSrt = () => {
    const content = cleanupRanges ? captionsToSrt(remapCaptionCues(displayCaptionCues, previewRanges).map((cue) => ({ ...cue, start: cue.start + clip.start, end: cue.end + clip.start })), clip.start, clip.start + keepRangesDuration(previewRanges)) : captionsToSrt(displayCaptionCues, clip.start, clip.end);
    if (!content) { toast.error("Não há legendas neste corte para exportar."); return; }
    const url = URL.createObjectURL(new Blob([content], { type: "application/x-subrip;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${clip.title.replace(/[^a-z0-9-_]/gi, "-").replace(/-+/g, "-").slice(0, 80) || "legendas"}.srt`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    toast.success("Arquivo de legendas SRT baixado.");
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(`${clip.title}\n\n${clip.hashtags.map((h) => "#" + h.replace(/^#+/, "")).join(" ")}`);
      toast.success("Legenda copiada");
    } catch {
      toast.error("Não foi possível copiar. Verifique a permissão da área de transferência.");
    }
  };

  return (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:gap-6">
            <div className="min-w-0 self-start lg:sticky lg:top-[88px] lg:z-20 lg:max-h-[calc(100vh-96px)] lg:overflow-y-auto">
        <div ref={previewSentinelRef} aria-hidden="true" className="h-px" /><div ref={previewBarRef} className={`pointer-events-auto bg-[#0A0822] pb-2 max-lg:top-14 max-lg:z-40 ${previewPinned ? "max-lg:fixed max-lg:inset-x-0 max-lg:mx-auto max-lg:w-full max-lg:max-w-[400px]" : "max-lg:sticky"}`}>{/* Prévia + Assistir/Pausar fixos ao rolar no celular; no desktop o layout é o atual. */}<div className="mx-auto w-full max-w-[340px] pb-2 lg:sticky lg:top-0 lg:z-20 lg:mx-0 lg:max-w-[min(440px,42vh)] lg:bg-[#0A0822]">
          <div ref={previewContainer} onClick={handlePreviewClick} onPointerDown={beginPreviewDrag} onPointerMove={updatePreviewDrag} onPointerUp={endPreviewDrag} onPointerCancel={endPreviewDrag} style={{ touchAction: "none", cursor: "grab", backgroundColor: blurredBackgroundActive ? videoAdjust.backgroundColor : undefined }} title="Arraste para posicionar o vídeo; clique curto reproduz ou pausa" className={`relative ${previewCollapsed ? "max-lg:hidden" : ""} ${orientation === "vertical" ? "aspect-[9/16] max-lg:mx-auto max-lg:h-[40dvh] max-lg:w-[calc(40dvh*9/16)] max-lg:max-w-full" : orientation === "square" ? "aspect-square max-lg:mx-auto max-lg:h-[40dvh] max-lg:w-[40dvh] max-lg:max-w-full" : "aspect-video"} overflow-hidden rounded-[1.75rem] border border-border bg-muted shadow-card [&:fullscreen]:!h-screen [&:fullscreen]:!w-screen [&:fullscreen]:!max-w-none [&:fullscreen]:!aspect-auto [&:fullscreen]:!rounded-none [&:fullscreen]:!border-0 [&:fullscreen]:!bg-black isolate`}>
            {blurredBackgroundActive ? (<video ref={blurredBackgroundVideo} src={src} muted playsInline preload="metadata" onLoadedMetadata={() => { const master = video.current; const background = blurredBackgroundVideo.current; if (!master || !background) return; background.currentTime = master.currentTime; if (background && master.paused) background.pause(); else void background.play().catch(() => undefined); }} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full object-cover" style={{ objectFit: "cover", transform: "scale(1.18)", filter: "blur(" + videoAdjust.blurStrength + "px) brightness(" + (1 - videoAdjust.backgroundDarken / 100) + ")", opacity: videoAdjust.backgroundColor ? 0 : 1, zIndex: -1 }} />) : null}
<Button type="button" size="icon" variant="pill" aria-label="Abrir prévia em tela cheia" className="absolute right-3 top-3 z-[70] bg-black/65 text-white hover:bg-black/80" onClick={() => { const target = previewContainer.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null; if (target?.requestFullscreen) void target.requestFullscreen(); else target?.webkitRequestFullscreen?.(); }}><Expand className="size-4" /></Button>
          <audio ref={musicPreview} loop preload="auto" className="hidden" aria-hidden="true" />
          <audio ref={narrationPreview} preload="auto" className="hidden" aria-hidden="true" onLoadedMetadata={(event) => {
            const duration = event.currentTarget.duration;
            setNarrationDuration(Number.isFinite(duration) ? duration : 0);
            if (Number.isFinite(duration) && duration > 0 && Math.abs((audioSettings.narrationDuration ?? 0) - duration) > 0.01) updateAudioSettings({ narrationDuration: duration });
          }} />
          {(clip.brollOverlays ?? []).map((overlay) => {
            const activePipOverlays = activeBrollIds
              .map((id) => (clip.brollOverlays ?? []).find((item) => item.id === id))
              .filter((item): item is ClipBrollOverlay => !!item && item.layout === "pip");
            const activePipIndex = activePipOverlays.findIndex((item) => item.id === overlay.id);
            const mediaClassName = overlay.layout === "full" ? "pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity" : "pointer-events-none absolute right-4 aspect-video rounded-xl border-2 border-white object-cover shadow-xl transition-opacity";
            const mediaStyle = {  objectPosition: cropX + "% 50%", width: overlay.layout === "pip" ? overlay.scale + "%" : "100%", height: overlay.layout === "full" ? "100%" : "auto", bottom: overlay.layout === "pip" ? `calc(1rem + ${Math.max(0, activePipIndex) * 30}% )` : undefined, maxHeight: overlay.layout === "pip" && activePipOverlays.length >= 3 ? "28%" : undefined, objectFit: "cover", opacity: activeBrollIds.includes(overlay.id) ? getBrollOpacity(overlay, time) : 0, zIndex: (overlay.layout === "pip" ? 40 : 20) + Math.max(0, activeBrollIds.indexOf(overlay.id))  } as const;
            const mediaRef = (element: HTMLVideoElement | HTMLImageElement | null) => { if (element) brollRefs.current.set(overlay.id, element); else brollRefs.current.delete(overlay.id); };
            if (isBrollImageFile(overlay.file)) return <img key={overlay.id} ref={mediaRef} alt="" className={mediaClassName} style={mediaStyle} aria-hidden="true" />;
            return <video key={overlay.id} ref={mediaRef} playsInline muted preload="metadata" className={mediaClassName} style={mediaStyle} aria-hidden="true" />;
          })}
          {(clip.cameraAngles ?? []).map((angle) => (
            <video key={angle.id} ref={(element) => { if (element) cameraAngleRefs.current.set(angle.id, element); else cameraAngleRefs.current.delete(angle.id); }} playsInline muted preload="metadata" className={`pointer-events-none absolute inset-0 h-full w-full ${isFullComposition ? "object-contain" : "object-cover"} transition-opacity`} style={{ transform: videoAdjustTransform(effectiveAdjust, videoMode), transformOrigin: "center", filter: imageFilterCss(videoAdjust) + (inHookIntro ? " " + effectFilterCss(clip.hookEffect) : ""), objectPosition: cropX + "% 50%", objectFit: isFullComposition ? "contain" : "cover", opacity: cameraTransition ? (cameraTransition.fromId === angle.id ? 1 - cameraTransition.progress : cameraTransition.toId === angle.id ? cameraTransition.progress : 0) : activeCameraId === angle.id ? 1 : 0, zIndex: cameraTransition?.fromId === angle.id ? 2 : cameraTransition?.toId === angle.id ? 3 : 1 }} aria-hidden="true" />
          ))}
          <video
            ref={video}
            src={src}
            playsInline
            preload="auto"
            onTimeUpdate={onTime} onPlay={() => { setPlaying(true); setPlayError(null); }} onPause={handlePreviewPause} onEnded={handlePreviewPause} onError={() => { setPlaying(false); setPlayError(playErrorMessage("NotSupportedError")); }}
            className={`h-full w-full ${blurredBackgroundActive ? "object-contain" : isFullComposition ? "object-contain bg-[#120a1f]" : "object-cover"} transition-opacity`}
            style={{ transform: videoAdjustTransform(effectiveAdjust, videoMode) + (videoAdjust.effect === "zoom-impacto" ? " scale(" + (1 + 0.1 * Math.min(1, previewElapsed / 0.6)) + ")" : ""), transformOrigin: "center", filter: imageFilterCss(videoAdjust) + (inHookIntro ? " " + effectFilterCss(clip.hookEffect) : ""), objectPosition: cropX + "% 50%", objectFit: blurredBackgroundActive || isFullComposition ? "contain" : "cover", visibility: ["dividida", "gradiente", "zoom"].includes(normalizeSceneLayout(clip.sceneLayout)) ? "hidden" : undefined, opacity: cameraTransition ? (cameraTransition.fromId === null ? 1 - cameraTransition.progress : 0) : activeCameraId ? 0 : 1, zIndex: cameraTransition?.fromId === null ? 2 : 1 }}
          />
                      {normalizeSceneLayout(clip.sceneLayout) === "dividida" && (
              <div className="pointer-events-none absolute inset-0 z-[5]">
                <div className="absolute left-0 top-0 h-1/2 w-full overflow-hidden"><video data-preview-sync="true" src={src} muted playsInline preload="auto" onLoadedMetadata={() => syncBlurredBackground(undefined, true)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: `${Math.min(100, Math.max(0, 25 + (clip.splitTopOffsetX ?? 0)))}% ${Math.min(100, Math.max(0, 50 + (clip.splitTopOffsetY ?? 0)))}%`, transform: `scale(${clip.splitTopZoom ?? 1})`, filter: imageFilterCss(effectiveAdjust) }} /></div>
                <div className="absolute bottom-0 left-0 h-1/2 w-full overflow-hidden"><video data-preview-sync="true" src={src} muted playsInline preload="auto" onLoadedMetadata={() => syncBlurredBackground(undefined, true)} className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: `${Math.min(100, Math.max(0, 75 + (clip.splitBottomOffsetX ?? 0)))}% ${Math.min(100, Math.max(0, 50 + (clip.splitBottomOffsetY ?? 0)))}%`, transform: `scale(${clip.splitBottomZoom ?? 1})`, filter: imageFilterCss(effectiveAdjust) }} /></div>
                <div className="absolute left-0 top-1/2 h-[3px] w-full -translate-y-1/2 bg-white" />
              </div>
            )}
            {normalizeSceneLayout(clip.sceneLayout) === "titulo" && (
              <div className="pointer-events-none absolute inset-x-0 top-0 z-[5] flex min-h-[16%] items-center justify-center border-b-4 border-pink-600 bg-gray-900 py-2 pl-4 pr-16 text-center">
                <span className="line-clamp-3 break-words text-base font-extrabold leading-tight sm:text-lg">{clip.sceneTitle || clip.title}</span>
              </div>
            )}
            {normalizeSceneLayout(clip.sceneLayout) === "gradiente" && (
              <div className="pointer-events-none absolute inset-0 z-[5] rounded-[inherit] p-[4.5%]" style={{ background: "linear-gradient(135deg,#7c3aed,#db2777 55%,#f59e0b)" }}>
                <video data-preview-sync="true" src={src} muted playsInline preload="auto" onLoadedMetadata={() => syncBlurredBackground(undefined, true)} className="h-full w-full rounded-3xl object-cover" style={{ transform: videoAdjustTransform(effectiveAdjust, videoMode), transformOrigin: "center", filter: imageFilterCss(videoAdjust) + (inHookIntro ? " " + effectFilterCss(clip.hookEffect) : ""), objectPosition: cropX + "% 50%" }} />
              </div>
            )}
            {normalizeSceneLayout(clip.sceneLayout) === "zoom" && (
              <video data-preview-sync="true" src={src} muted playsInline preload="auto" onLoadedMetadata={() => syncBlurredBackground(undefined, true)} className="pointer-events-none absolute inset-0 z-[5] h-full w-full object-cover" style={{ transform: `scale(${1 + Math.min(previewElapsed / Math.max(clip.end - clip.start, 0.1), 1) * 0.16})`, transformOrigin: "center 42%", filter: imageFilterCss(videoAdjust) + (inHookIntro ? " " + effectFilterCss(clip.hookEffect) : ""), objectPosition: cropX + "% 50%" }} />
            )}
            {showHook && previewElapsed < 3 && (<div className="pointer-events-none absolute inset-x-[5%] top-[5%] z-30 text-center"><span className="inline-block max-w-full whitespace-normal break-words px-[0.6em] py-[0.35em] font-extrabold leading-[1.25]" style={{ background: hookBackgroundOption(clip.hookBackground).background, color: hookBackgroundOption(clip.hookBackground).color, fontSize: `${previewWidth * 0.066}px`, borderRadius: clip.hookBackground === "balao" ? "0.4em" : clip.hookBackground === "gradiente" ? "0.25em" : clip.hookBackground === "jornal" || clip.hookBackground === "papel-rasgado" ? "0" : "0.08em", clipPath: clip.hookBackground === "papel-rasgado" ? "polygon(1% 12%, 8% 2%, 22% 8%, 38% 0%, 55% 7%, 72% 1%, 88% 8%, 99% 3%, 98% 88%, 90% 98%, 74% 92%, 58% 100%, 40% 93%, 24% 99%, 9% 92%, 0% 97%)" : undefined, transform: clip.hookBackground === "marca-texto" ? "rotate(-0.6deg)" : undefined, boxShadow: hookBackgroundOption(clip.hookBackground).background === "transparent" || clip.hookBackground === "papel-rasgado" ? "none" : "0 0.12em 0.45em rgba(0,0,0,0.35)", textShadow: hookBackgroundOption(clip.hookBackground).background === "transparent" ? "0 0.04em 0.18em rgba(0,0,0,0.85), 0 0 0.04em rgba(0,0,0,0.9)" : "none", WebkitTextStroke: hookBackgroundOption(clip.hookBackground).background === "transparent" ? "0.015em rgba(0,0,0,0.55)" : undefined }}>{clip.hook}</span></div>)} <div aria-hidden className="pointer-events-none absolute inset-0 z-10" style={{ background: effectOverlayCss(inHookIntro && clip.hookEffect && clip.hookEffect !== "none" ? clip.hookEffect : videoAdjust.effect) }} />{clip.brandText ? <div className="pointer-events-none absolute bottom-3 left-3 z-20 text-sm font-semibold text-white drop-shadow">{clip.brandText}</div> : null}{previewCaptionText && (
            <div className="absolute inset-x-5 z-30 cursor-grab touch-none -translate-y-1/2 text-center" onPointerDown={(e) => { e.stopPropagation(); const el = e.currentTarget.parentElement; if (!el) return; const move = (ev: PointerEvent) => { const r = el.getBoundingClientRect(); updateCaptionStyle({ positionY: Math.round(Math.min(92, Math.max(4, ((ev.clientY - r.top) / r.height) * 100))) }); }; const up = () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); }; window.addEventListener("pointermove", move); window.addEventListener("pointerup", up); }} style={{ top: `${Math.min(84, Math.max(16, previewCaptionPositionY))}%` }}>{showCaptionSample && (<div className="mb-1"><span className="inline-block rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-white">Amostra</span></div>)}
              <span style={{...captionCssForPreset(captionStyle), fontSize: `${captionStyle.fontSize / 1080 * previewWidth}px`, transform: `scale(${captionPopScale})`, transformOrigin: "center" }} className={captionStyle.preset === "caixa-preta" ? "inline-block rounded-xl px-3 py-2 font-extrabold shadow-lg" : captionStyle.preset === "classica" ? "inline-block font-extrabold [text-shadow:0_3px_5px_#000,2px_2px_0_#000,-2px_-2px_0_#000]" : "inline-block font-bold [text-shadow:0_2px_5px_#000]"}>{captionStyle.animation === "word-highlight" && captionWordsMatch && !showCaptionSample ? captionWordsForCue.map((word, index) => <span key={word.start} style={{ ...(activeCaptionWordIndex === index ? { backgroundColor: captionStyle.color, color: captionStyle.backgroundColor, borderRadius: "0.2em", padding: "0 0.08em", textShadow: "none" } : {}), marginRight: index < captionWordsForCue.length - 1 ? "0.3em" : undefined }}>{word.word}</span>) : previewCaptionText}</span>
            </div>
          )}
          {!playing && (
            <button
              type="button"
                        aria-label="Reproduzir"
              className="absolute left-1/2 top-1/2 z-40 flex size-14 min-h-[44px] min-w-[44px] -translate-x-1/2 -translate-y-1/2 touch-manipulation items-center justify-center rounded-full"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-black/55 text-white shadow-lg ring-1 ring-white/40 backdrop-blur-sm">
                <Play className="ml-1 size-7" />
              </span>
            </button>
          )}
          <div role="slider" aria-label="Buscar posição na prévia" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)} tabIndex={0} title="Clique para buscar uma posição" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); const rect = event.currentTarget.getBoundingClientRect(); const ratio = rect.width > 0 ? Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)) : 0; seekWithinClip(cleanToAbsoluteTime(ratio * previewDuration, previewRanges)); }} onKeyDown={(event) => { if (event.key === "ArrowRight") seekWithinClip(cleanToAbsoluteTime(Math.min(previewDuration, previewElapsed + 5), previewRanges)); if (event.key === "ArrowLeft") seekWithinClip(cleanToAbsoluteTime(Math.max(0, previewElapsed - 5), previewRanges)); }} className="absolute inset-x-0 bottom-0 z-[60] h-3 cursor-pointer bg-background/40">
            <div className="h-full bg-primary" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
          <button type="button" onClick={toggle} className="flex min-h-[44px] touch-manipulation items-center gap-1.5 rounded-full bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-glow sm:gap-2 sm:px-5 sm:text-base">
            {playing ? <Pause className="size-5" /> : <Play className="size-5" />}
            {playing ? "Pausar" : "Assistir"}
          </button><Button type="button" variant="pill" size="sm" className="shrink-0 lg:hidden" aria-expanded={!previewCollapsed} onClick={() => setPreviewCollapsed((value) => !value)}>{previewCollapsed ? "Mostrar prévia" : "Recolher"}</Button><span className="ml-auto shrink-0 whitespace-nowrap text-[11px] sm:text-xs">{formatTime(previewElapsed)} / {formatTime(previewDuration)}</span>
        </div>
        </div>{playError ? <p role="alert" className="mt-2 text-sm font-medium text-destructive">{playError}</p> : null}{previewPinned ? <div aria-hidden="true" className="lg:hidden" style={{ height: previewPlaceholderHeight }} /> : null}<div className="pointer-events-auto mt-2 flex flex-wrap items-center justify-between gap-2 px-1">
          <span className="text-[11px] text-muted-foreground">Posicione o cursor para dividir o corte</span>
          <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg" onClick={() => onSplit(time)} disabled={time - clip.start < 10 || clip.end - time < 10}>
            <Scissors className="mr-1.5 size-3.5" /> Dividir neste ponto
          </Button>
        </div>
        {onApplySettingsToAll && (clipCount ?? 0) > 1 ? (
          <div className="pointer-events-auto mt-2 px-1">
            <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg" onClick={() => setConfirmApplySettings((value) => !value)}>
              <Copy className="mr-1.5 size-3.5" /> Aplicar a todos os cortes
            </Button>
            {confirmApplySettings ? (
              <div className="mt-2 space-y-2 rounded-xl border border-border bg-card p-3 text-xs text-muted-foreground">
                <p>Isso copia o estilo de legenda, o modo de vídeo e se o gancho de texto e o trecho gancho estão ligados ou desligados deste corte para todos os outros cortes do projeto.</p>
                <p>Título, texto do gancho, tempos do corte e tempos do trecho gancho de cada corte ficam como estão.</p>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" className="h-8 rounded-lg" onClick={() => { onApplySettingsToAll(clip); setConfirmApplySettings(false); }}>Aplicar em todos os cortes</Button>
                  <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg" onClick={() => setConfirmApplySettings(false)}>Cancelar</Button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="pointer-events-auto mt-3 space-y-3 rounded-xl border border-border bg-surface p-3">
          <div className="flex items-center justify-between text-xs font-semibold"><span>Ajuste rápido do corte</span><span className="font-mono text-muted-foreground">{formatTime(clip.start)} – {formatTime(clip.end)}</span></div>
          <TrimEdgeControl label="Início" value={clip.start} min={trimWindow.min} max={trimWindow.max} onValue={(next) => applyTrimEdge("start", next)} />
          <TrimEdgeControl label="Fim" value={clip.end} min={trimWindow.min} max={trimWindow.max} onValue={(next) => applyTrimEdge("end", next)} />
        </div>
        
      </div>

      <div className="flex min-w-0 flex-col lg:max-h-[calc(100vh-96px)]"><div className="min-w-0 space-y-5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
        <div>
          <label className="block text-xs font-semibold text-muted-foreground" htmlFor="clip-title">Título do corte</label>
          <Input
            id="clip-title"
            className="mt-2 h-12 text-lg font-bold"
            value={clip.title}
            maxLength={60}
            onChange={(event) => onChange({ ...clip, title: event.target.value })}
          />
          <p className="mt-2 text-sm text-muted-foreground">{clip.reason}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            {clip.hashtags.map((h) => (
              <span key={h} className="rounded-full bg-secondary px-3 py-1 font-mono text-xs">
                {"#" + h.replace(/^#+/, "")}</span>
            ))}
          </div>
        </div>

        <Tabs value={editorTab} onValueChange={(value) => { setEditorTab(value); requestAnimationFrame(() => document.getElementById("editor-painel")?.scrollIntoView({ block: "start", behavior: "smooth" })); }} className="w-full max-w-full min-w-0 space-y-3" style={{ scrollMarginTop: previewCollapsed ? "124px" : "calc(40dvh + 112px)", "--corta-tabs-top": previewCollapsed ? "124px" : "calc(40dvh + 112px)" } as React.CSSProperties} id="editor-painel" data-preview-collapsed={previewCollapsed}>
                  <TabsList data-mobile-tabs="editor" className="sticky top-[calc(40dvh+112px)] z-30 grid h-auto w-full max-w-full grid-cols-5 gap-1 overflow-visible bg-[#1A1246] p-1 lg:top-0 [&>*]:min-h-[44px] [&>*]:min-w-0 [&>*]:whitespace-normal [&>*]:break-words [&>*]:px-0.5 [&>*]:text-center [&>*]:text-[11px] [&>*]:leading-tight [&>*]:text-[#EDE9FF] [&>*[data-state=active]]:bg-[#3B1470] [&>*[data-state=active]]:text-white sm:[&>*]:text-sm lg:[&>*]:min-h-0 lg:[&>*]:px-2">
            <TabsTrigger value="video">Vídeo</TabsTrigger>
            <TabsTrigger value="legendas">Legendas</TabsTrigger>
            <TabsTrigger value="audio">Áudio</TabsTrigger>
            <TabsTrigger value="broll">B-roll/Câmeras</TabsTrigger>
            <TabsTrigger value="enquadramento" className="max-md:hidden" data-mobile-hide="enquadramento-duplicado">Enquadramento</TabsTrigger>
          </TabsList>
          <TabsContent value="broll" className="space-y-5 pt-2">
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Inserções B-roll">
          <div className="flex items-center justify-between gap-3">
            <div><h3 className="font-semibold">B-roll / imagens de apoio</h3><p className="text-xs text-muted-foreground">Insira até 3 vídeos ou imagens em pontos específicos, em tela cheia ou picture-in-picture, do seu aparelho ou do banco abaixo.</p></div>
            <Clapperboard className="size-5 text-primary" />
          </div>
          <input ref={brollInput} type="file" multiple accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp" className="hidden" aria-label="Adicionar vídeos ou imagens B-roll" onChange={(event) => { addBrollFiles(Array.from(event.target.files ?? [])); event.currentTarget.value = ""; }} />
          {(clip.brollOverlays ?? []).length > 0 ? (
            <div className="space-y-3">
              {(clip.brollOverlays ?? []).map((overlay) => (
                <div key={overlay.id} className="space-y-2 rounded-xl border border-border/70 bg-background/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-medium">{overlay.name}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).filter((item) => item.id !== overlay.id) })} aria-label={"Remover " + overlay.name}><Trash2 className="size-4" /></Button>
                  </div>
                  <label className="block text-xs text-muted-foreground">Início <strong>{formatTime(overlay.start - clip.start)}</strong><input type="range" min={0} max={Math.max(clip.start, overlay.end - 1)} step="0.1" value={overlay.start} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, start: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>
                  <label className="block text-xs text-muted-foreground">Fim <strong>{formatTime(overlay.end - clip.start)}</strong><input type="range" min={Math.min(clip.end, overlay.start + 1)} max={keepRangesDuration(previewRanges)} step="0.1" value={overlay.end} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, end: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs text-muted-foreground">Exibir como<select value={overlay.layout} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, layout: event.target.value as "pip" | "full" } : item) })} className="mt-2 h-9 w-full rounded-lg border border-border bg-background px-2"><option value="pip">Picture-in-picture</option><option value="full">Tela cheia</option></select></label>
                    <label className="text-xs text-muted-foreground">Escala <strong>{overlay.scale}%</strong><input type="range" min="20" max="60" value={overlay.scale} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, scale: Number(event.target.value) } : item) })} className="mt-2 w-full" disabled={overlay.layout === "full"} /></label>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <label className="text-xs text-muted-foreground">Fade-in <strong>{overlay.transitionIn.toFixed(1)} s</strong><input type="range" min="0" max="2" step="0.1" value={overlay.transitionIn} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, transitionIn: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>
                    <label className="text-xs text-muted-foreground">Fade-out <strong>{overlay.transitionOut.toFixed(1)} s</strong><input type="range" min="0" max="2" step="0.1" value={overlay.transitionOut} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, transitionOut: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>
                  </div>
                  {!isBrollImageFile(overlay.file) && (<label className="block text-xs text-muted-foreground">Início dentro do arquivo <strong>{overlay.sourceOffset.toFixed(1)} s</strong><input type="range" min="0" max="60" step="0.5" value={overlay.sourceOffset} onChange={(event) => onChange({ ...clip, brollOverlays: (clip.brollOverlays ?? []).map((item) => item.id === overlay.id ? { ...item, sourceOffset: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>)}
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-muted-foreground">Nenhuma inserção B-roll carregada.</p>}
          <Button type="button" variant="outline" className="w-full" onClick={() => brollInput.current?.click()} disabled={(clip.brollOverlays ?? []).length >= BROLL_MAX_OVERLAYS}>Adicionar vídeos ou imagens B-roll</Button>
              <BrollSuggestions words={effectiveWords} clipStart={clip.start} clipEnd={clip.end} existing={clip.brollOverlays ?? []} disabled={(clip.brollOverlays ?? []).length >= BROLL_MAX_OVERLAYS} onAccept={(file, suggestion) => addBrollFiles([file], { start: suggestion.start, duration: suggestion.end - suggestion.start })} onOpenSettings={onOpenSettings} /><StockBrollSearch onAdd={(file) => addBrollFiles([file])} disabled={(clip.brollOverlays ?? []).length >= BROLL_MAX_OVERLAYS} onOpenSettings={onOpenSettings} />
        </section>

        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Câmeras adicionais">
          <div className="flex items-center justify-between gap-3">
            <div><h3 className="font-semibold">Multicâmera</h3><p className="text-xs text-muted-foreground">Adicione até 3 ângulos extras e sincronize cada fonte com o vídeo principal.</p></div>
            <Camera className="size-5 text-primary" />
          </div>
          <input ref={cameraInput} type="file" multiple accept="video/mp4,video/webm,video/quicktime" className="hidden" aria-label="Adicionar ângulos de câmera" onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            const existing = clip.cameraAngles ?? [];
            if (existing.length + files.length > 3) { toast.error("Você pode adicionar até 3 câmeras extras por corte."); event.currentTarget.value = ""; return; }
            const accepted = files.filter((file) => file.size > 0 && file.size <= 300 * 1024 * 1024 && ["video/mp4", "video/webm", "video/quicktime"].includes(file.type.toLowerCase()));
            if (accepted.length !== files.length) toast.error("Use vídeos MP4, WebM ou MOV de até 300 MB cada.");
            const total = existing.reduce((sum, angle) => sum + angle.file.size, 0) + accepted.reduce((sum, file) => sum + file.size, 0);
            if (total > 600 * 1024 * 1024) { toast.error("Os ângulos extras podem ocupar até 600 MB por corte."); event.currentTarget.value = ""; return; }
            const added = accepted.map((file) => ({ id: crypto.randomUUID(), name: file.name, file, syncOffset: 0 }));
            if (added.length) { onChange({ ...clip, cameraAngles: [...existing, ...added] }); setCameraSwitchAngleId(added[0]?.id ?? ""); }
            event.currentTarget.value = "";
          }} />
          {(clip.cameraAngles ?? []).length > 0 ? (
            <div className="space-y-3">
              {(clip.cameraAngles ?? []).map((angle) => (
                <div key={angle.id} className="space-y-2 rounded-xl border border-border/70 bg-background/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-xs font-medium">{angle.name}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...clip, cameraAngles: (clip.cameraAngles ?? []).filter((item) => item.id !== angle.id), cameraSwitches: (clip.cameraSwitches ?? []).filter((item) => item.angleId !== angle.id) })} aria-label={`Remover ${angle.name}`}><Trash2 className="size-4" /></Button>
                  </div>
                  <label className="block text-xs text-muted-foreground">Sincronização da fonte <strong>{angle.syncOffset.toFixed(1)} s</strong><input type="range" min="-60" max="60" step="0.1" value={angle.syncOffset} onChange={(event) => onChange({ ...clip, cameraAngles: (clip.cameraAngles ?? []).map((item) => item.id === angle.id ? { ...item, syncOffset: Number(event.target.value) } : item) })} className="mt-2 w-full" /></label>
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-muted-foreground">Nenhuma câmera adicional carregada.</p>}
          <Button type="button" variant="outline" className="w-full" onClick={() => cameraInput.current?.click()} disabled={(clip.cameraAngles ?? []).length >= 3}>Adicionar ângulo de câmera</Button>
          {(clip.cameraAngles ?? []).length > 0 && (
            <div className="space-y-2 rounded-xl border border-border/70 bg-background/60 p-3">
              <p className="text-xs font-medium">Trocar câmera no playhead</p>
              <label className="block text-xs text-muted-foreground">Transição: {cameraTransitionDuration === 0 ? "Corte seco" : `Dissolver · ${cameraTransitionDuration.toFixed(1)} s`}<input type="range" min="0" max={maxCameraTransitionDuration(clip.cameraSwitches ?? [], Math.max(clip.start, Math.min(clip.end, Math.round(time * 10) / 10)), clip.end)} step="0.1" value={Math.min(cameraTransitionDuration, maxCameraTransitionDuration(clip.cameraSwitches ?? [], Math.max(clip.start, Math.min(clip.end, Math.round(time * 10) / 10)), clip.end))} onChange={(event) => setCameraTransitionDuration(Number(event.target.value))} className="mt-2 w-full" /></label>
              <select value={cameraSwitchAngleId} onChange={(event) => setCameraSwitchAngleId(event.target.value)} className="h-10 w-full rounded-lg border border-border bg-background px-3 text-sm text-foreground">
                {(clip.cameraAngles ?? []).map((angle) => <option key={angle.id} value={angle.id}>{angle.name}</option>)}
              </select>
              <Button type="button" size="sm" className="w-full" onClick={() => {
                if (!cameraSwitchAngleId) return;
                const at = Math.max(clip.start, Math.min(clip.end, Math.round(time * 10) / 10));
                const switches = [...(clip.cameraSwitches ?? []).filter((item) => Math.abs(item.at - at) > 0.2), { at, angleId: cameraSwitchAngleId, transitionDuration: cameraTransitionDuration }].sort((a, b) => a.at - b.at);
                if (switches.length > 20) { toast.error("O limite é de 20 trocas de câmera por corte."); return; }
                try { validateCameraSwitches(switches, clip.cameraAngles ?? []); }
                catch { toast.error("A transição se sobreporia à troca seguinte ou anterior. Reduza a duração ou ajuste o ponto."); return; }
                onChange({ ...clip, cameraSwitches: switches });
                const selectedAngle = (clip.cameraAngles ?? []).find((angle) => angle.id === cameraSwitchAngleId);
                const selectedVideo = cameraAngleRefs.current.get(cameraSwitchAngleId);
                if (selectedAngle && selectedVideo && selectedVideo.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
                  const target = at + selectedAngle.syncOffset;
                  if (target >= 0 && target < selectedVideo.duration) {
                    selectedVideo.currentTime = target;
                    setActiveCameraId(cameraSwitchAngleId);
                  }
                }
                toast.success(`Troca de câmera marcada em ${formatTime(at - clip.start)}.`);
              }}>Marcar troca em {formatTime(time - clip.start)}</Button>
              {(clip.cameraSwitches ?? []).filter((item) => item.at >= clip.start && item.at <= clip.end).map((item) => (
                <div key={`${item.at}-${item.angleId}`} className="space-y-1 rounded-lg border border-border/60 p-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span>{formatTime(item.at - clip.start)} · {(clip.cameraAngles ?? []).find((angle) => angle.id === item.angleId)?.name ?? "Câmera"}</span>
                    <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...clip, cameraSwitches: (clip.cameraSwitches ?? []).filter((candidate) => candidate !== item) })} aria-label="Remover troca de câmera"><Trash2 className="size-3.5" /></Button>
                  </div>
                  <label className="block text-[11px] text-muted-foreground">{(item.transitionDuration ?? 0) === 0 ? "Corte seco" : `Dissolução · ${(item.transitionDuration ?? 0).toFixed(1)} s`}<input type="range" min="0" max={maxCameraTransitionDuration(clip.cameraSwitches ?? [], item.at, clip.end)} step="0.1" value={Math.min(item.transitionDuration ?? 0, maxCameraTransitionDuration(clip.cameraSwitches ?? [], item.at, clip.end))} onChange={(event) => onChange({ ...clip, cameraSwitches: (clip.cameraSwitches ?? []).map((candidate) => candidate === item ? { ...candidate, transitionDuration: Number(event.target.value) } : candidate) })} className="mt-1 w-full" aria-label={`Duração da transição em ${formatTime(item.at - clip.start)}`} /></label>
                </div>
              ))}
            </div>
          )}
        </section>

        </TabsContent>
          <TabsContent value="audio" className="space-y-5 pt-2">
            <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Faixas da edição">
          <div>
            <h3 className="font-semibold">Faixas da edição</h3>
            <p className="text-xs text-muted-foreground">Controles independentes para o áudio original e as legendas. O vídeo permanece como fonte principal.</p>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <div><p className="text-sm font-medium">Vídeo original</p><p className="text-[11px] text-muted-foreground">Faixa principal · sempre ativa</p></div>
            <span className="rounded-full bg-primary/10 px-2 py-1 text-[10px] font-semibold text-primary">VÍDEO</span>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <div><p className="text-sm font-medium">Áudio original</p><p className="text-[11px] text-muted-foreground">{audioEnabled ? "Incluído na exportação" : "Silenciado na exportação"}</p></div>
            <Switch checked={audioEnabled} onCheckedChange={(checked) => updateAudioSettings({ includeOriginal: checked })} aria-label="Incluir áudio original na exportação" />
          </div>
          <label className="block rounded-xl border border-border/70 bg-background/60 p-3 text-xs text-muted-foreground">Volume do áudio original <strong className="ml-1">{originalVolume}%</strong><input type="range" min="0" max="100" step="1" value={originalVolume} onChange={(event) => updateAudioSettings({ originalVolume: Number(event.target.value) })} className="mt-2 w-full" disabled={!audioEnabled} /></label>
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <label className="text-xs text-muted-foreground">Fade-in <strong className="ml-1">{originalFadeIn.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={originalFadeIn} onChange={(event) => updateAudioSettings({ originalFadeIn: Number(event.target.value) })} className="mt-2 w-full" disabled={!audioEnabled} /></label>
            <label className="text-xs text-muted-foreground">Fade-out <strong className="ml-1">{originalFadeOut.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={originalFadeOut} onChange={(event) => updateAudioSettings({ originalFadeOut: Number(event.target.value) })} className="mt-2 w-full" disabled={!audioEnabled} /></label>
          </div>
          <div className="space-y-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium">Música de fundo</p><p className="text-[11px] text-muted-foreground">Arquivo local · até 25 MB · MP3, WAV, OGG ou outro áudio compatível</p></div>
              <Music2 className="size-5 text-primary" />
            </div>
            <input ref={musicInput} type="file" accept="audio/*" className="hidden" aria-label="Selecionar música de fundo" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size <= 0 || file.size > 25 * 1024 * 1024 || !file.type.toLowerCase().startsWith("audio/")) {
                toast.error("Escolha um áudio válido de até 25 MB.");
                event.currentTarget.value = "";
                return;
              }
              updateAudioSettings({ backgroundMusic: file, backgroundMusicName: file.name, backgroundMusicOffset: 0 });
            }} />
            {backgroundMusic ? (
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-foreground">{backgroundMusicName}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => { updateAudioSettings({ backgroundMusic: undefined, backgroundMusicName: undefined, backgroundMusicOffset: 0 }); if (musicInput.current) musicInput.current.value = ""; }} aria-label="Remover música de fundo"><Trash2 className="size-4" /></Button>
              </div>
            ) : <Button type="button" variant="outline" className="w-full" onClick={() => musicInput.current?.click()}>Adicionar música de fundo</Button>}
            <label className="block text-xs text-muted-foreground">Volume da música <strong className="ml-1">{backgroundVolume}%</strong><input type="range" min="0" max="100" step="1" value={backgroundVolume} onChange={(event) => updateAudioSettings({ backgroundVolume: Number(event.target.value) })} className="mt-2 w-full" disabled={!backgroundMusic} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-muted-foreground">Fade-in <strong className="ml-1">{backgroundFadeIn.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={backgroundFadeIn} onChange={(event) => updateAudioSettings({ backgroundFadeIn: Number(event.target.value) })} className="mt-2 w-full" disabled={!backgroundMusic} /></label>
              <label className="text-xs text-muted-foreground">Fade-out <strong className="ml-1">{backgroundFadeOut.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={backgroundFadeOut} onChange={(event) => updateAudioSettings({ backgroundFadeOut: Number(event.target.value) })} className="mt-2 w-full" disabled={!backgroundMusic} /></label>
            </div>
            <p className="text-[10px] text-muted-foreground">A música começa no ponto salvo do arquivo, repete se for mais curta e mantém a continuidade ao dividir cortes.</p>
          </div>
          <div className="space-y-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <div className="flex items-center justify-between gap-3">
              <div><p className="text-sm font-medium">Narração / voz em off</p><p className="text-[11px] text-muted-foreground">Faixa independente · arquivo local até 25 MB</p></div>
              <Mic className="size-5 text-primary" />
            </div>
            <input ref={narrationInput} type="file" accept="audio/*" className="hidden" aria-label="Selecionar arquivo de narração" onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              if (file.size <= 0 || file.size > 25 * 1024 * 1024 || !file.type.toLowerCase().startsWith("audio/")) {
                toast.error("Escolha um áudio válido de até 25 MB.");
                event.currentTarget.value = "";
                return;
              }
              updateAudioSettings({ narration: file, narrationName: file.name, narrationDuration: undefined, narrationSourceOffset: 0 });
              setNarrationDuration(0);
            }} />
            {narrationFile ? (
              <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-xs text-foreground">{narrationName}</span>
                <Button type="button" size="sm" variant="ghost" onClick={() => { updateAudioSettings({ narration: undefined, narrationName: undefined, narrationDuration: undefined, narrationSourceOffset: 0 }); setNarrationDuration(0); if (narrationInput.current) narrationInput.current.value = ""; }} aria-label="Remover narração"><Trash2 className="size-4" /></Button>
              </div>
            ) : <Button type="button" variant="outline" className="w-full" onClick={() => narrationInput.current?.click()}>Adicionar narração</Button>}
            <label className="block text-xs text-muted-foreground">Volume da narração <strong className="ml-1">{narrationVolume}%</strong><input type="range" min="0" max="100" step="1" value={narrationVolume} onChange={(event) => updateAudioSettings({ narrationVolume: Number(event.target.value) })} className="mt-2 w-full" disabled={!narrationFile} /></label>
            <div className="flex items-center justify-between gap-3 rounded-lg border border-border/70 p-3"><div><p className="text-xs font-medium">Reduzir música durante a narração</p><p className="text-[10px] text-muted-foreground">A música cai para 35% enquanto a voz estiver ativa</p></div><Switch checked={duckMusicDuringNarration} onCheckedChange={(checked) => updateAudioSettings({ duckMusicDuringNarration: checked })} aria-label="Reduzir música durante a narração" disabled={!backgroundMusic || !narrationFile} /></div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3"><div><p className="flex items-center gap-2 text-sm font-medium">Volume normalizado <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">Premium</span></p><p className="text-xs text-muted-foreground">Ao exportar, o volume final sai no padrão das plataformas (cerca de -14 LUFS), sem estourar.</p></div><Switch aria-label="Volume normalizado" checked={normalizeVolume} onCheckedChange={(checked) => updateAudioSettings({ normalizeVolume: checked })} /></div><ProfanityCensor audioSettings={audioSettings} words={effectiveWords} clipStart={clip.start} onChange={updateAudioSettings} />
            <label className="block text-xs text-muted-foreground">Iniciar após o começo do corte <strong>{narrationOffset.toFixed(1)} s</strong><input type="range" min="0" max="60" step="0.5" value={narrationOffset} onChange={(event) => updateAudioSettings({ narrationOffset: Number(event.target.value) })} className="mt-2 w-full" disabled={!narrationFile} /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-muted-foreground">Fade-in <strong className="ml-1">{narrationFadeIn.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={narrationFadeIn} onChange={(event) => updateAudioSettings({ narrationFadeIn: Number(event.target.value) })} className="mt-2 w-full" disabled={!narrationFile} /></label>
              <label className="text-xs text-muted-foreground">Fade-out <strong className="ml-1">{narrationFadeOut.toFixed(1)} s</strong><input type="range" min="0" max="5" step="0.5" value={narrationFadeOut} onChange={(event) => updateAudioSettings({ narrationFadeOut: Number(event.target.value) })} className="mt-2 w-full" disabled={!narrationFile} /></label>
            </div>
            <p className="text-[10px] text-muted-foreground">A narração entra no tempo definido, toca uma vez e é misturada ao áudio original e à música de fundo durante a exportação.</p>
          </div>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/70 bg-background/60 p-3">
            <div><p className="text-sm font-medium">Legendas</p><p className="text-[11px] text-muted-foreground">{captions ? "Gravadas no vídeo exportado" : "Ocultas na exportação"}</p></div>
            <Switch checked={captions} onCheckedChange={setCaptions} aria-label="Incluir legendas na exportação" />
          </div>
        </section>

        </TabsContent>
          <TabsContent value="video" data-mobile-video="simples" className="space-y-5 pt-2"><section aria-label="Formato do vídeo" data-mobile-section="formato" className="space-y-2 rounded-xl border border-border/60 bg-card/40 p-3 md:hidden"><p className="text-sm font-medium">Formato</p><div className="grid grid-cols-3 gap-2" role="group" aria-label="Formato do vídeo no celular">{([["vertical", "9:16"], ["square", "1:1"], ["horizontal", "16:9"]] as const).map(([value, label]) => (<button key={value} type="button" aria-pressed={orientation === value} onClick={() => setOrientation(value)} className={orientation === value ? "min-h-12 rounded-lg bg-primary px-3 text-base font-semibold text-primary-foreground" : "min-h-12 rounded-lg border border-border bg-card px-3 text-base font-semibold"}>{label}</button>))}</div><p className="text-xs text-muted-foreground">Vale para a prévia e para o vídeo exportado.</p></section><div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <label htmlFor="export-orientation" className="block text-xs font-semibold text-muted-foreground">Formato</label><select id="export-orientation" aria-label="Formato do vídeo" value={orientation} onChange={(event) => { const nextOrientation = event.target.value as ClipOrientation; setOrientation(nextOrientation); onChange({ ...clip, orientation: nextOrientation }); }} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground">
            <option value="vertical">Vertical · 9:16 · Shorts, Reels e TikTok</option>
            <option value="horizontal">Horizontal · 16:9 · YouTube e telas</option><option value="square">Quadrado · 1:1 · Feed</option>
          </select>
          <label htmlFor="export-resolution" className="block text-xs font-semibold text-muted-foreground">Resolução de exportação</label>
          <select id="export-resolution" value={resolution} onChange={(event) => setResolution(Number(event.target.value) as 720 | 1080)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground">
            <option value={720}>720p · {orientation === "vertical" ? "720 × 1280" : orientation === "square" ? "720 × 720" : "1280 × 720"} · arquivo mais leve</option>
            <option value={1080}>1080p · {orientation === "vertical" ? "1080 × 1920" : orientation === "square" ? "1080 × 1080" : "1920 × 1080"} · alta definição</option>
          </select>
          <p className="text-[11px] text-muted-foreground">A entrega final é sempre MP4 para facilitar a abertura em celulares, computadores e TVs.</p>
        </div>
        {/* Ajustes básicos primeiro: as abas normais vêm antes das Ferramentas Premium, em seção separada depois das abas. */}<section aria-label="Modo de vídeo" data-mobile-section="modo" className="space-y-2 rounded-2xl border border-border bg-surface p-4"><span className="block text-xs font-semibold text-muted-foreground">Modo de vídeo</span><div className="grid grid-cols-3 gap-2">{([{ mode: "blurred", name: "Fundo desfocado", description: "Vídeo inteiro com fundo borrado." }, { mode: "cropped", name: "Recortado", description: "Preenche a tela, segue o rosto." }, { mode: "original", name: "Original", description: "Horizontal, como foi gravado." }] as const).map((option) => { const selected = videoMode === option.mode; return (<button key={option.mode} type="button" aria-pressed={selected} onClick={() => { onChange(applyVideoMode(clip, option.mode)); }} className={selected ? "flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl border-2 border-violet-500 bg-background p-3 text-center ring-2 ring-cyan-400" : "flex w-full min-w-0 flex-col items-center gap-1.5 rounded-xl border border-border bg-background p-3 text-center"}><span aria-hidden="true" className="relative block h-16 w-9 overflow-hidden rounded-md border border-border bg-muted">{option.mode === "blurred" && (<><span className="absolute inset-0 bg-cyan-400/40 blur-[2px]" /><span className="absolute inset-x-1.5 top-2 bottom-2 rounded-[2px] bg-violet-500/70" /></>)}{option.mode === "cropped" && <span className="absolute inset-0 bg-gradient-to-br from-violet-500/80 to-cyan-400/80" />}{option.mode === "original" && <span className="absolute inset-x-0 top-1/2 h-5 -translate-y-1/2 bg-violet-500/70" />}</span><span className="text-sm font-semibold text-foreground">{option.name}</span><span className="text-xs text-muted-foreground">{option.description}</span></button>); })}</div></section>        <section aria-label="Cena e enquadramento" data-mobile-section="cena" className="space-y-3 rounded-2xl border border-border/70 bg-card/60 p-4">
          <div>
            <h3 className="text-sm font-semibold">Cena e enquadramento</h3>
            <p className="text-xs text-muted-foreground">Vale na prévia e na exportação vertical.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {SCENE_LAYOUT_OPTIONS.map((opcao) => (
              <button key={opcao.value} type="button" aria-pressed={normalizeSceneLayout(clip.sceneLayout) === opcao.value} onClick={() => onChange({ ...clip, sceneLayout: opcao.value, sceneTitle: clip.sceneTitle ?? clip.title })} className={normalizeSceneLayout(clip.sceneLayout) === opcao.value ? "rounded-xl border border-primary bg-primary/10 p-3 text-left" : "rounded-xl border border-border bg-background/60 p-3 text-left hover:border-primary/50"}>
                <span className="block text-sm font-semibold">{opcao.label}</span>
                <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{opcao.hint}</span>
              </button>
            ))}
          </div>
          {normalizeSceneLayout(clip.sceneLayout) === "titulo" && (
            <label className="block text-xs text-muted-foreground">Texto do título
              <input value={clip.sceneTitle ?? clip.title} maxLength={80} onChange={(e) => onChange({ ...clip, sceneTitle: e.target.value })} className="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground" />
            </label>
          )}
        </section>
        <section aria-label="Cenas e ajustes de imagem" data-mobile-section="enquadrar" className="space-y-4 rounded-2xl border border-border bg-surface p-4"><p className="text-sm text-muted-foreground md:hidden">Arraste na prévia para enquadrar. Zoom e posição têm número; Centrar volta ao meio. Na tela dividida, ajuste cima e baixo separadamente.</p>
<div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-semibold">Cenas do corte</h3><span className="text-xs text-muted-foreground">{`${scenes.length} ${scenes.length === 1 ? "cena" : "cenas"}`}</span></div>
<p className="text-xs leading-relaxed text-muted-foreground">Detecte mudanças de quadro ou divida manualmente. Toque numa cena para ver na prévia e ajustar zoom e posição só dela. Arraste na prévia para reposicionar.</p>
<div className="flex flex-wrap gap-2">
<Button type="button" variant="pill" size="sm" disabled={detectingScenes} onClick={() => void detectScenes()}>{detectingScenes ? "Detectando…" : "Detectar cenas"}</Button>
<Button type="button" variant="pill" size="sm" onClick={() => { if (activeScene) { const next = splitScene(scenes, activeScene.id, time); updateScenes(next); setSceneMessage(next.length > scenes.length ? "Cena dividida no ponto atual." : "Avance um pouco na prévia para dividir esta cena."); } }}>Dividir cena aqui</Button>
<Button type="button" variant="pill" size="sm" onClick={() => { updateScenes(buildScenes(clip.start, clip.end, [], videoAdjust)); setSelectedSceneId(null); setSceneMessage("Cenas reunidas numa só."); }}>Reunir cenas</Button>
</div>
{sceneMessage ? <p role="status" className="text-xs text-muted-foreground">{sceneMessage}</p> : null}
<div className="flex gap-2 overflow-x-auto pb-1" role="list" aria-label="Lista de cenas">
{scenes.map((scene, index) => (<button key={scene.id} type="button" onClick={() => { setSelectedSceneId(scene.id); seekWithinClip(scene.start + 0.01); }} aria-pressed={activeScene?.id === scene.id} className={"min-w-28 shrink-0 rounded-xl border px-3 py-2 text-left text-xs " + (activeScene?.id === scene.id ? "border-primary bg-primary/15 text-foreground" : "border-border bg-background text-muted-foreground")}><span className="block font-semibold">Cena {index + 1}</span><span>{formatTime(scene.start - clip.start)}–{formatTime(scene.end - clip.start)}</span><span className="block">Zoom {scene.zoom.toFixed(2)}×</span></button>))}
</div>
{activeScene ? (<div className="space-y-3">
{sceneLayout !== "dividida" ? (<>
<label className="grid gap-2 text-xs font-semibold">Zoom {activeScene.zoom.toFixed(2)}×<Slider aria-label="Zoom" min={1} max={2.5} step={0.01} value={[activeScene.zoom]} onValueChange={([value]) => { if (value !== undefined) updateActiveScene({ zoom: value }); }} /></label>
</>) : null}
{sceneLayout === "dividida" ? (<div className="grid gap-3 rounded-xl border border-violet-500/40 bg-violet-500/5 p-3"><p className="text-xs font-semibold">Tela dividida ativa (modo exclusivo, sem sobreposição): ajuste zoom e posição só em cada metade aqui; os controles gerais de zoom/posição da cena e do vídeo ficam ocultos enquanto ela estiver ativa.</p><div className="grid grid-cols-2 gap-2"><Button type="button" size="sm" variant={splitHalf === "top" ? "default" : "outline"} aria-pressed={splitHalf === "top"} onClick={() => setSplitHalf("top")}>Cima</Button><Button type="button" size="sm" variant={splitHalf === "bottom" ? "default" : "outline"} aria-pressed={splitHalf === "bottom"} onClick={() => setSplitHalf("bottom")}>Baixo</Button></div><p className="text-[11px] text-muted-foreground">Arraste a metade de cima ou de baixo na prévia para mover aquela metade.</p><label className="grid gap-2 text-xs font-semibold">Posição horizontal da metade <strong>{`${Math.round(splitHalf === "top" ? clip.splitTopOffsetX ?? 0 : clip.splitBottomOffsetX ?? 0)}%`}</strong><Slider aria-label="Posição horizontal da metade" value={[splitHalf === "top" ? clip.splitTopOffsetX ?? 0 : clip.splitBottomOffsetX ?? 0]} min={-50} max={50} step={1} onValueChange={([value]) => updateSplitHalf(splitHalf === "top" ? { splitTopOffsetX: value ?? 0 } : { splitBottomOffsetX: value ?? 0 })} /></label><label className="grid gap-2 text-xs font-semibold">Posição vertical da metade <strong>{`${Math.round(splitHalf === "top" ? clip.splitTopOffsetY ?? 0 : clip.splitBottomOffsetY ?? 0)}%`}</strong><Slider aria-label="Posição vertical da metade" value={[splitHalf === "top" ? clip.splitTopOffsetY ?? 0 : clip.splitBottomOffsetY ?? 0]} min={-50} max={50} step={1} onValueChange={([value]) => updateSplitHalf(splitHalf === "top" ? { splitTopOffsetY: value ?? 0 } : { splitBottomOffsetY: value ?? 0 })} /></label><label className="grid gap-2 text-xs font-semibold">Zoom da metade <strong>{`${Math.round((splitHalf === "top" ? clip.splitTopZoom ?? 1 : clip.splitBottomZoom ?? 1) * 100)}%`}</strong><Slider aria-label="Zoom da metade" value={[splitHalf === "top" ? clip.splitTopZoom ?? 1 : clip.splitBottomZoom ?? 1]} min={1} max={2} step={0.05} onValueChange={([value]) => updateSplitHalf(splitHalf === "top" ? { splitTopZoom: value ?? 1 } : { splitBottomZoom: value ?? 1 })} /></label><Button type="button" size="sm" variant="outline" onClick={() => updateSplitHalf(splitHalf === "top" ? { splitTopOffsetX: 0, splitTopOffsetY: 0, splitTopZoom: 1 } : { splitBottomOffsetX: 0, splitBottomOffsetY: 0, splitBottomZoom: 1 })}>Centrar metade (zerar)</Button></div>) : null}<label className="grid gap-2 text-xs font-semibold"><span>Posição horizontal <strong className="ml-1">{Math.round(activeScene.offsetX) + "%"}</strong></span><Slider aria-label="Posição horizontal" min={-50} max={50} step={1} value={[activeScene.offsetX]} onValueChange={([value]) => { if (value !== undefined) updateActiveScene({ offsetX: value }); }} /></label>
{sceneLayout !== "dividida" ? (<>
<label className="grid gap-2 text-xs font-semibold"><span>Posição vertical <strong className="ml-1">{Math.round(activeScene.offsetY) + "%"}</strong></span><Slider aria-label="Posição vertical" min={-50} max={50} step={1} value={[activeScene.offsetY]} onValueChange={([value]) => { if (value !== undefined) updateActiveScene({ offsetY: value }); }} /></label>
</>) : null}
{sceneLayout !== "dividida" ? (<>
<div className="flex flex-wrap gap-2" aria-label="Posições rápidas da cena">
<Button type="button" variant="pill" size="sm" onClick={() => updateActiveScene({ offsetX: -35 })}>Esquerda</Button><Button type="button" variant="pill" size="sm" onClick={() => updateActiveScene({ offsetX: 0, offsetY: 0 })}>Centrar (zerar posição)</Button><Button type="button" variant="pill" size="sm" onClick={() => updateActiveScene({ offsetX: 35 })}>Direita</Button>
</div></>) : null}
<Button type="button" variant="pill" size="sm" onClick={() => { setCopiedSceneId(activeScene.id); setSceneMessage("Ajuste copiado. Abra outra cena e toque em Colar ajuste."); }}>Copiar ajuste</Button>
<Button type="button" variant="pill" size="sm" disabled={!copiedSceneId || copiedSceneId === activeScene.id} onClick={() => { if (copiedSceneId) updateScenes(copySceneAdjust(scenes, copiedSceneId, activeScene.id)); }}>Colar ajuste</Button>
<Button type="button" variant="pill" size="sm" onClick={() => updateScenes(applyAdjustToAllScenes(scenes, activeScene))}>Aplicar a todas as cenas</Button>
</div>) : null}
<div className="space-y-3 border-t border-border pt-4"><h4 className="text-sm font-semibold">Imagem e velocidade</h4>
<label className="grid gap-2 text-xs font-semibold">Brilho {videoAdjust.brightness}%<Slider aria-label="Brilho" min={50} max={150} step={1} value={[videoAdjust.brightness]} onValueChange={([value]) => { if (value !== undefined) updateVideoAdjust({ brightness: value }); }} /></label>
<label className="grid gap-2 text-xs font-semibold">Contraste {videoAdjust.contrast}%<Slider aria-label="Contraste" min={50} max={150} step={1} value={[videoAdjust.contrast]} onValueChange={([value]) => { if (value !== undefined) updateVideoAdjust({ contrast: value }); }} /></label>
<label className="grid gap-2 text-xs font-semibold">Saturação {videoAdjust.saturation}%<Slider aria-label="Saturação" min={0} max={200} step={1} value={[videoAdjust.saturation]} onValueChange={([value]) => { if (value !== undefined) updateVideoAdjust({ saturation: value }); }} /></label>
<label className="grid gap-2 text-xs font-semibold">Velocidade do corte {videoAdjust.speed.toFixed(2)}×<Slider aria-label="Velocidade do corte" min={0.5} max={2} step={0.05} value={[videoAdjust.speed]} onValueChange={([value]) => { if (value !== undefined) updateVideoAdjust({ speed: value }); }} /></label>
<div className="flex flex-wrap gap-2">{[0.5, 0.75, 1, 1.25, 1.5, 2].map((speed) => (<Button key={speed} type="button" variant="pill" size="sm" aria-pressed={videoAdjust.speed === speed} onClick={() => updateVideoAdjust({ speed })}>{speed}×</Button>))}<Button type="button" variant="pill" size="sm" onClick={() => updateVideoAdjust({ brightness: 100, contrast: 100, saturation: 100, speed: 1 })}>Restaurar imagem</Button></div>
</div></section>

        <section aria-label="Ajuste de vídeo" data-mobile-section="ajustes" className="space-y-3 rounded-2xl border border-border bg-surface p-4"><div className="space-y-2"><p className="text-sm font-medium">Efeito de imagem <span className="font-normal text-muted-foreground">(toque de novo no efeito ativo para desligar)</span></p><div className="flex flex-wrap gap-2" role="group" aria-label="Efeito de imagem">{IMAGE_EFFECTS.map((e) => (<button key={e.value} type="button" aria-pressed={(videoAdjust.effect ?? "none") === e.value} onClick={() => onChange({ ...clip, videoAdjust: { ...videoAdjust, effect: toggleImageEffect(videoAdjust.effect ?? "none", e.value) } })} className={(videoAdjust.effect ?? "none") === e.value ? "min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground" : "min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold"}>{e.label}</button>))}</div></div>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h3 className="font-semibold">Ajuste de vídeo</h3>
              <p className="text-xs text-muted-foreground">Zoom, posição e fundo com prévia ao vivo. Você também pode arrastar o vídeo na prévia para posicionar; clique curto reproduz ou pausa.</p>
            </div>
            <Button type="button" size="sm" variant="outline" onClick={() => onChange({ ...clip, videoAdjust: { ...DEFAULT_VIDEO_ADJUST } })}>Voltar ao padrão</Button>
          </div>
          {sceneLayout !== "dividida" ? (<>
          <p className="text-[11px] text-muted-foreground">Zoom aproxima a imagem; Tamanho define quanto da tela o vídeo ocupa no fundo desfocado.</p><label className="block text-xs text-muted-foreground">Zoom <strong className="ml-1">{effectiveAdjust.zoom.toFixed(2) + "×"}</strong><Slider className="[&>span:last-child]:border-2 [&>span:last-child]:border-violet-500 [&>span:last-child]:bg-white" aria-label="Zoom" value={[effectiveAdjust.zoom]} min={1} max={2.5} step={0.01} onValueChange={([value]) => updateVideoAdjust({ zoom: value ?? 1 })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-xs text-muted-foreground">Posição horizontal <strong className="ml-1">{Math.round(effectiveAdjust.offsetX) + "%"}</strong><Slider className="[&>span:last-child]:border-2 [&>span:last-child]:border-violet-500 [&>span:last-child]:bg-white" aria-label="Posição horizontal" value={[effectiveAdjust.offsetX]} min={-50} max={50} step={1} onValueChange={([value]) => updateVideoAdjust({ offsetX: value ?? 0 })} /></label>
            <label className="block text-xs text-muted-foreground">Posição vertical <strong className="ml-1">{Math.round(effectiveAdjust.offsetY) + "%"}</strong><Slider className="[&>span:last-child]:border-2 [&>span:last-child]:border-violet-500 [&>span:last-child]:bg-white" aria-label="Posição vertical" value={[effectiveAdjust.offsetY]} min={-50} max={50} step={1} onValueChange={([value]) => updateVideoAdjust({ offsetY: value ?? 0 })} /></label>
          </div>
          </>) : (<p role="note" className="rounded-lg border border-violet-500/40 bg-violet-500/10 p-3 text-xs text-muted-foreground">Tela dividida ativa: zoom e posição gerais do vídeo ficam ocultos para não se sobreporem às metades. Ajuste cada metade na seção de enquadramento; efeito e fundo continuam valendo para o vídeo inteiro.</p>)}
          <label className={videoMode !== "blurred" ? "block text-xs text-muted-foreground opacity-50" : "block text-xs text-muted-foreground"}>Tamanho do vídeo (fundo desfocado) <strong className="ml-1">{Math.round(videoAdjust.foregroundScale) + "%"}</strong><Slider className="[&>span:last-child]:border-2 [&>span:last-child]:border-violet-500 [&>span:last-child]:bg-white" aria-label="Tamanho do vídeo no fundo desfocado" value={[videoAdjust.foregroundScale]} min={50} max={100} step={1} disabled={videoMode !== "blurred"} onValueChange={([value]) => updateVideoAdjust({ foregroundScale: value ?? 100 })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className={videoMode !== "blurred" || videoAdjust.backgroundColor ? "block text-xs text-muted-foreground opacity-50" : "block text-xs text-muted-foreground"}>Desfoque do fundo <strong className="ml-1">{Math.round(videoAdjust.blurStrength) + "px"}</strong><Slider aria-label="Desfoque do fundo" value={[videoAdjust.blurStrength]} min={0} max={60} step={1} disabled={videoMode !== "blurred" || !!videoAdjust.backgroundColor} onValueChange={([value]) => updateVideoAdjust({ blurStrength: value ?? DEFAULT_VIDEO_ADJUST.blurStrength })} /></label>
            <label className={videoMode !== "blurred" || videoAdjust.backgroundColor ? "block text-xs text-muted-foreground opacity-50" : "block text-xs text-muted-foreground"}>Escurecer fundo <strong className="ml-1">{Math.round(videoAdjust.backgroundDarken) + "%"}</strong><Slider className="[&>span:last-child]:border-2 [&>span:last-child]:border-violet-500 [&>span:last-child]:bg-white" aria-label="Escurecer fundo" value={[videoAdjust.backgroundDarken]} min={0} max={80} step={1} disabled={videoMode !== "blurred" || !!videoAdjust.backgroundColor} onValueChange={([value]) => updateVideoAdjust({ backgroundDarken: value ?? DEFAULT_VIDEO_ADJUST.backgroundDarken })} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className={videoMode !== "blurred" ? "flex items-center gap-2 text-xs text-muted-foreground opacity-50" : "flex items-center gap-2 text-xs text-muted-foreground"}>Cor de fundo<input aria-label="Cor de fundo do vídeo" type="color" value={videoAdjust.backgroundColor ?? "#1a1246"} disabled={videoMode !== "blurred"} onChange={(event) => updateVideoAdjust({ backgroundColor: event.target.value })} className="h-9 w-14 cursor-pointer rounded-lg border border-border bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50" /></label>
            <Button type="button" size="sm" variant="outline" disabled={!videoAdjust.backgroundColor || videoMode !== "blurred"} title={videoAdjust.backgroundColor ? "Voltar ao fundo desfocado" : "O desfoque já está em uso; escolha uma cor para trocar por fundo sólido"} onClick={() => updateVideoAdjust({ backgroundColor: undefined })}>Usar desfoque</Button>
            <span className="text-[11px] text-muted-foreground">{videoMode !== "blurred" ? null : videoAdjust.backgroundColor ? "Fundo sólido ativo (" + videoAdjust.backgroundColor + ") no lugar do desfoque — toque em Usar desfoque para voltar." : "Desfoque ativo — escolha uma cor para usar fundo sólido no lugar do desfoque."}</span>
          </div>
          {videoMode !== "blurred" ? <p className="text-[11px] text-muted-foreground">Tamanho, desfoque, escurecer e cor valem no modo Fundo desfocado. Zoom e posição valem em todos os modos; no Recortado, combinam com o enquadramento e o seguir rosto.</p> : null}
        </section> <section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Gancho no topo"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Gancho no topo</h3><p className="text-xs text-muted-foreground">Frase curta nos primeiros 3 segundos, na prévia e no export. Escreva a sua ou peça uma sugestão à IA.</p></div><Switch checked={clip.hookEnabled !== false} onCheckedChange={(checked) => onChange({ ...clip, hookEnabled: checked })} aria-label="Mostrar gancho no topo" /></div><label className="block text-xs text-muted-foreground" htmlFor="clip-hook">Texto do gancho</label><div className="flex flex-wrap items-start gap-2"><Input id="clip-hook" className="min-w-[180px] flex-1" value={clip.hook ?? ""} maxLength={80} placeholder="Ex.: Ninguém te contou isso" onChange={(event) => { setHookPhraseError(null); onChange({ ...clip, hook: event.target.value }); }} /><Button type="button" size="sm" variant="outline" disabled={!effectiveWords.length || hookPhraseLoading} onClick={() => void suggestHookPhrase()}>{hookPhraseLoading ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}{hookPhraseLoading ? "Achar frase…" : "Achar frase com IA"}</Button></div>{!effectiveWords.length ? <p className="text-xs text-muted-foreground">Sem transcrição neste corte — escreva o gancho manualmente.</p> : null}{hookPhraseError ? <p className="text-xs text-destructive">{hookPhraseError}</p> : null}           <div>
            <p className="text-xs font-medium text-muted-foreground">Fundo do gancho</p>
            <div className="mt-2 grid grid-cols-4 gap-2">
              {HOOK_BACKGROUND_OPTIONS.map((opcao) => (
                <button key={opcao.value} type="button" aria-pressed={normalizeHookBackground(clip.hookBackground) === opcao.value} onClick={() => onChange({ ...clip, hookBackground: opcao.value })} className={normalizeHookBackground(clip.hookBackground) === opcao.value ? "rounded-xl border-2 border-primary p-1.5 text-left" : "rounded-xl border border-border p-1.5 text-left hover:border-primary/50"}>
                  <span className="flex h-9 items-center justify-center rounded-lg px-1 text-center text-[10px] font-extrabold leading-none" style={{ background: opcao.background, color: opcao.color }}>Aa</span>
                  <span className="mt-1 block text-[10px] leading-tight text-muted-foreground">{opcao.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 border-t pt-3"><div><p className="text-sm font-medium">Trecho gancho no início</p><p className="text-xs text-muted-foreground">O melhor momento toca primeiro e depois o corte inteiro.</p></div><Switch checked={activeHookSegment !== null} onCheckedChange={(checked) => onChange({ ...clip, hookSegmentEnabled: checked })} aria-label="Tocar trecho gancho no início" /></div><div className="flex flex-wrap items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={!effectiveWords.length || hookSegmentLoading} onClick={() => void suggestHookSegment()}>{hookSegmentLoading ? <Loader2 className="mr-1.5 size-3.5 animate-spin" /> : null}{hookSegmentLoading ? "Achar trecho…" : "Achar trecho com IA"}</Button>{clip.hookSegment ? <span className="text-xs text-muted-foreground">{formatTime(clip.hookSegment.start)}–{formatTime(clip.hookSegment.end)} do vídeo</span> : null}{clip.hookSegment ? <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...clip, hookSegment: undefined, hookSegmentEnabled: undefined })}>Remover</Button> : null}</div>{!effectiveWords.length ? <p className="text-xs text-muted-foreground">Sem transcrição neste corte — o trecho gancho precisa da transcrição.</p> : null}{hookSegmentError ? <p className="text-xs text-destructive">{hookSegmentError}</p> : null}<div className="space-y-2"><p className="text-sm font-medium">Efeito do gancho (só no trecho inicial)</p><div className="flex flex-wrap gap-2" role="group" aria-label="Efeito do gancho">{IMAGE_EFFECTS.map((e) => (<button key={e.value} type="button" aria-pressed={(clip.hookEffect ?? "none") === e.value} onClick={() => onChange({ ...clip, hookEffect: toggleImageEffect(clip.hookEffect ?? "none", e.value) })} className={(clip.hookEffect ?? "none") === e.value ? "min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground" : "min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold"}>{e.label}</button>))}</div><label className="block space-y-1"><span className="text-sm font-medium">Logo / @ no vídeo</span><input value={clip.brandText ?? ""} onChange={(e) => onChange({ ...clip, brandText: e.target.value })} placeholder="@seucanal" className="min-h-11 w-full rounded-lg border border-border bg-card px-3 text-base" /></label></div></section> {/* Teste de dois ganchos fica nas Ferramentas Premium, depois das abas básicas. */} <section aria-label="Marcar início e fim na transcrição" data-mobile-section="transcricao" className="space-y-2 rounded-xl border border-border/60 bg-card/40 p-3 md:hidden"><p className="text-sm font-medium">Transcrição: toque na palavra de {markNext === "start" ? "início" : "fim"}</p><div className="flex max-h-40 flex-wrap gap-1 overflow-y-auto">{words.filter((w) => w.end >= clip.start - 15 && w.start <= clip.end + 15).slice(0, 140).map((w, i) => (<button key={i} type="button" onClick={() => markWord(w)} className={w.start >= clip.start && w.end <= clip.end ? "min-h-9 rounded-md bg-primary/20 px-2 text-sm font-medium" : "min-h-9 rounded-md px-2 text-sm text-muted-foreground"}>{w.word}</button>))}</div></section><details data-mobile-section="mais-opcoes" className="mobile-more-options"><summary className="flex min-h-11 cursor-pointer items-center rounded-xl border border-border/60 bg-card/40 px-3 text-sm font-semibold md:hidden">Mais opções</summary><section className="space-y-3 rounded-2xl border border-border bg-surface p-4" aria-label="Remover silêncios"><div className="flex items-center justify-between gap-3"><div><h3 className="font-semibold">Remover silêncios</h3><p className="text-xs text-muted-foreground">Corta pausas longas{cleanupRemoveFillers ? " e vícios de fala" : ""} na prévia e no export, mantendo um respiro curto.{detectedKeepRanges.length ? ` −${cleanupRemoved.toFixed(1).replace(".", ",")}s de pausas.` : ""}</p></div><Switch checked={cleanupRanges !== undefined} disabled={!detectedKeepRanges.length && !cleanupRanges} onCheckedChange={(checked) => { previewRangeIndexRef.current = 0; onChange({ ...clip, cleanup: checked ? { enabled: true, removeFillers: cleanupRemoveFillers, keepRanges: detectedKeepRanges } : { enabled: false, removeFillers: cleanupRemoveFillers, keepRanges: clip.cleanup?.keepRanges ?? detectedKeepRanges } }); }} aria-label="Remover silêncios" /></div><div className="flex items-center justify-between gap-3 border-t pt-3"><div><p className="text-sm font-medium">Incluir vícios de fala</p><p className="text-xs text-muted-foreground">Remove hesitações e “hum”/“tipo” isolados entre pausas.</p></div><Switch checked={cleanupRemoveFillers} onCheckedChange={(checked) => { const ranges = detectKeepRanges(effectiveWords, clip.start, clip.end, { removeFillers: checked }); previewRangeIndexRef.current = 0; onChange({ ...clip, cleanup: { enabled: cleanupRanges !== undefined && ranges.length > 0, removeFillers: checked, keepRanges: ranges } }); }} aria-label="Incluir vícios de fala" /></div>{!effectiveWords.length ? <p className="text-xs text-muted-foreground">Sem transcrição neste corte — a remoção de silêncios precisa dos timestamps das palavras.</p> : !detectedKeepRanges.length ? <p className="text-xs text-muted-foreground">Sem fala detectada neste corte — nada para manter.</p> : <p className="text-xs text-muted-foreground">{cleanupRanges ? `Duração limpa: ${formatTime(keepRangesDuration(cleanupRanges))} em ${cleanupRanges.length} trecho${cleanupRanges.length === 1 ? "" : "s"}.` : `Duração limpa seria ${formatTime(keepRangesDuration(detectedKeepRanges))}.`}</p>}</section>
            {/* Timeline decorativa removida a pedido: play/pause, barra de progresso clicável, slider de navegação, ajuste rápido e dividir continuam funcionais. */}
        </details></TabsContent>
          <TabsContent value="legendas" className="space-y-5 pt-2"><section aria-label="Legendas automáticas" className="space-y-3 rounded-xl border border-border/60 bg-card/40 p-3 md:hidden"><div className="flex items-center justify-between gap-2"><p className="text-base font-semibold">Legendas automáticas</p><span className="text-sm text-muted-foreground">{words.length === 0 ? "Sem transcrição" : captionStyle.enabled ? "Ligadas" : "Desligadas"}</span></div><button type="button" disabled={words.length === 0} onClick={() => updateCaptionStyle({ enabled: !captionStyle.enabled })} className="min-h-12 w-full rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground disabled:opacity-50">{captionStyle.enabled ? "Desativar legendas" : "Ativar legendas automáticas"}</button><div className="flex flex-wrap gap-2" role="group" aria-label="Modelo de legenda">{([["word-highlight", "Palavra por palavra"], ["pop", "Pop"], ["none", "Linha inteira"]] as const).map(([value, label]) => (<button key={value} type="button" aria-pressed={captionStyle.animation === value} onClick={() => updateCaptionStyle({ animation: value, enabled: true })} className={captionStyle.animation === value ? "min-h-11 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground" : "min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold"}>{label}</button>))}</div><div className="flex flex-wrap gap-2"><button type="button" aria-pressed={captionStyle.highlightColor !== captionStyle.color} onClick={() => updateCaptionStyle({ highlightColor: captionStyle.highlightColor !== captionStyle.color ? captionStyle.color : "#FDE047" })} className="min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold">Destaque palavra-chave {captionStyle.highlightColor !== captionStyle.color ? "ligado" : "desligado"}</button><button type="button" aria-pressed={Boolean(captionStyle.emoji)} onClick={() => updateCaptionStyle({ emoji: !captionStyle.emoji })} className="min-h-11 rounded-full border border-border bg-card px-4 text-sm font-semibold">Emoji {captionStyle.emoji ? "ligado" : "desligado"}</button></div><label className="block space-y-1"><span className="text-sm font-medium">Posição da legenda (ou arraste na prévia)</span><input type="range" min={4} max={92} value={captionStyle.positionY} onChange={(e) => updateCaptionStyle({ positionY: Number(e.target.value) })} className="w-full" /></label></section>
            <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <div>
            <h3 className="font-semibold">Legendas · editor</h3>
            <p className="text-xs text-muted-foreground">Corrija o texto de cada trecho. As alterações aparecem na prévia e serão gravadas no vídeo.</p>
          </div>
            <div className="space-y-2">
            
            <p className="text-xs font-medium text-muted-foreground">Estilo da legenda</p>
              <div className="grid grid-cols-2 gap-2">
                {CAPTION_PRESET_IDS.map((presetId) => {
            const preset = captionPresetStyle(presetId);
            const selected = captionStyle.preset === presetId;
            const sampleStyle = {
              ...captionStyle,
              preset: presetId,
              fontFamily: preset.fontFamily,
              color: preset.color,
              highlightColor: preset.highlightColor,
              backgroundColor: preset.backgroundColor ?? captionStyle.backgroundColor,
            };
            return (
              <button
                key={presetId}
                type="button"
                aria-pressed={selected}
                onClick={() => updateCaptionStyle({ ...sampleStyle, uppercase: preset.uppercase })}
                
              className={`min-h-[64px] w-full min-w-0 cursor-pointer touch-manipulation rounded-xl border p-2 text-left ${selected ? "border-primary bg-primary/10" : "border-border bg-background"}`}>
              <span className="pointer-events-none block max-w-full break-words whitespace-normal leading-tight" style={{ ...captionCssForPreset(sampleStyle), fontSize: 12 }}>SEU TEXTO AQUI</span>
                <span className="pointer-events-none mt-1 block break-words text-[11px] font-medium leading-tight">{preset.label}</span>
              </button>
              );
          })}
              </div>
            </div>
              <div className="space-y-2">


              <p className="text-xs font-medium text-muted-foreground">Posição <strong>{captionStyle.positionY}%</strong></p>
                <div className="flex gap-2">
                
                  {(
            [["Embaixo", 78], ["Meio", 50], ["Topo", 22]] as const
            
            ).map(([label, value]) => (
              
              <Button key={label} type="button" size="sm" variant={captionStyle.positionY === value ? "default" : "outline"} onClick={() => updateCaptionStyle({ positionY: value })}>{label}</Button>
              ))}
                </div>
                  <input aria-label="Posição vertical da legenda" type="range" min="15" max="90" value={captionStyle.positionY} onChange={(event) => updateCaptionStyle({ positionY: Number(event.target.value) })} className="w-full" />
                  {(clip.hook ?? "").trim().length > 0 && captionStyle.positionY < 30 ? (
            <p className="text-[11px] text-muted-foreground">Com o gancho ativo, a legenda desce para 32% na prévia e na exportação.</p>
            ) : null}
                </div>
                <div className="space-y-2">
                
                <p className="text-xs font-medium text-muted-foreground">Tamanho <strong>{captionStyle.fontSize}</strong></p>
                  <div className="flex gap-2">
                    {(
            
            [["Pequeno", 64], ["Médio", 84], ["Grande", 104]] as const
            ).map(([label, value]) => (
              <Button key={label} type="button" size="sm" variant={captionStyle.fontSize === value ? "default" : "outline"} onClick={() => updateCaptionStyle({ fontSize: value })}>{label}</Button>
              ))}
                  </div>
                  <input aria-label="Tamanho da fonte" type="range" min="40" max="120" value={captionStyle.fontSize} onChange={(event) => updateCaptionStyle({ fontSize: Number(event.target.value) })} className="w-full" />
                </div>
              <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Cor do texto</p>
              
              <div className="flex gap-2">
                {(
            [["Branco", "#FFFFFF"], ["Amarelo", "#FFE600"], ["Verde", "#00E676"], ["Rosa", "#FF3D81"], ["Azul", "#38BDF8"], ["Preto", "#000000"]] as const
            ).map(([label, value]) => (
              
              <button key={label} type="button" aria-label={label} aria-pressed={captionStyle.color === value} onClick={() => updateCaptionStyle({ color: value })} className={captionStyle.color === value ? "h-8 w-8 rounded-full border-2 border-primary" : "h-8 w-8 rounded-full border border-border"} style={{ backgroundColor: value }} />
              ))}
              </div>
              </div>
              <div className="space-y-2">
              <div className="flex items-center justify-between gap-3"><span className="text-xs font-medium">Mostrar legendas</span><Switch checked={captions} onCheckedChange={setCaptions} /></div>
                <div className="flex items-center justify-between gap-3"><span className="text-xs font-medium">MAIÚSCULAS</span><Switch checked={captionStyle.uppercase ?? false} onCheckedChange={(checked) => updateCaptionStyle({ uppercase: checked })} /></div>
                <div className="flex items-center justify-between gap-3"><span className="text-xs font-medium">Destaque por palavra</span><Switch checked={captionStyle.animation === "word-highlight"} onCheckedChange={(checked) => updateCaptionStyle({ animation: checked ? "word-highlight" : "none" })} /></div>
              </div>
              <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Palavras por bloco</p>
              
              <div className="flex gap-2">
                {(
            [2, 3, 4, 5]
            ).map((value) => (
              
              <Button key={value} type="button" size="sm" variant={(captionStyle.wordsPerCue ?? 3) === value ? "default" : "outline"} onClick={() => { if ((captionStyle.wordsPerCue ?? 3) !== value) setPendingWordsPerCue(value); }}>{value}</Button>
              ))}
              </div>
                {pendingWordsPerCue !== null ? (
            <div className="space-y-2 rounded-xl border border-border bg-background p-3">
            <p className="text-xs text-muted-foreground">{`Mudar para ${pendingWordsPerCue} palavras por bloco`} reconstrói as legendas e descarta os textos editados manualmente. Continuar?</p>
            <div className="flex gap-2">
            
            <Button type="button" size="sm" variant="outline" onClick={() => setPendingWordsPerCue(null)}>Cancelar</Button>
            <Button type="button" size="sm" onClick={() => applyWordsPerCue(pendingWordsPerCue)}>Reconstruir legendas</Button></div></div>) : null}</div>
                  
                
              
              
          <div className="space-y-2 rounded-xl border border-border/70 bg-background/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Trechos de legenda</span>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10px] text-muted-foreground">{`${captionCues.length} trechos`}</span>
                <Button type="button" size="sm" variant="outline" onClick={() => {
                  const next = insertCaptionCue(captionCues, time, clip.start, clip.end);
                  if (!next) { toast.error("Não há espaço livre para inserir outra legenda neste ponto."); return; }
                  const inserted = next.findIndex((cue) => cue.text === "Nova legenda" && !captionCues.some((old) => old.start === cue.start && old.end === cue.end));
                  onChange({ ...clip, captions: next });
                  if (inserted >= 0) { setSelectedCueIndex(inserted); seekWithinClip(next[inserted]!.start); }
                  toast.success("Legenda manual adicionada.");
                }}>Adicionar legenda</Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">Abra um trecho para editar texto, tempos e sincronização por palavra.</p>
          </div>
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {captionCues.length ? captionCues.map((cue, index) => (
              <div key={index} className={`rounded-xl border p-2 ${selectedCueIndex === index ? "border-primary bg-primary/5" : "border-border/70 [&>*:not(:first-child)]:hidden"}`}>
                <button type="button" onClick={() => { setSelectedCueIndex(selectedCueIndex === index ? -1 : index); seekWithinClip(cue.start); }} aria-expanded={selectedCueIndex === index} className="mb-2 flex w-full items-center justify-between gap-2 text-left">
                  <span className="text-xs font-semibold">{`Trecho ${index + 1}`}</span>
                  <span className="font-mono text-[10px] text-muted-foreground">{formatTime(cue.start)} – {formatTime(cue.end)} · editar</span>
                </button>
                <div className="mb-2 grid grid-cols-2 gap-2">
                  <label className="text-[10px] text-muted-foreground">Início (s)<input type="number" min={0} max={(cue.end - 0.1).toFixed(2)} step="0.01" inputMode="decimal" value={cue.start.toFixed(2)} onChange={(event) => editCaptionTiming(index, "start", Number(event.target.value))} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground" /></label>
                  <label className="text-[10px] text-muted-foreground">Fim (s)<input type="number" min={(cue.start + 0.1).toFixed(2)} max={keepRangesDuration(previewRanges).toFixed(2)} step="0.01" inputMode="decimal" value={cue.end.toFixed(2)} onChange={(event) => editCaptionTiming(index, "end", Number(event.target.value))} className="mt-1 h-9 w-full rounded-lg border border-border bg-background px-2 text-xs text-foreground" /></label>
                </div>
                <div className="mb-2 flex items-center justify-between"><Button type="button" size="sm" variant="outline" onClick={() => restoreSpokenCaption(index)}>Voltar ao texto falado</Button><Button type="button" size="sm" variant="ghost" className="h-8 text-destructive hover:text-destructive" onClick={() => {
                  const next = removeCaptionCue(captionCues, index);
                  onChange({ ...clip, captions: next });
                  setSelectedCueIndex(Math.max(0, Math.min(index, next.length - 1)));
                  toast.success("Legenda removida.");
                }}><Trash2 className="mr-1 h-3.5 w-3.5" />Remover legenda</Button></div>
                <textarea value={cue.text} maxLength={240} rows={2} onFocus={() => setSelectedCueIndex(index)} onChange={(event) => editCaption(index, event.target.value)} aria-label={"Editar legenda em " + formatTime(cue.start)} className="w-full resize-y rounded-lg bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary" />
                <div className="mt-3 space-y-2 rounded-lg bg-muted/40 p-2">
                  <p className="text-[10px] font-semibold text-muted-foreground">Sincronização por palavra · ajuste manual</p>
                  {effectiveWords.map((word, wordIndex) => ({ word, wordIndex })).filter(({ word }) => word.start >= cue.start && word.end <= cue.end).map(({ word, wordIndex }) => (
                    <div key={wordIndex} className="grid grid-cols-[minmax(0,1fr)_76px_76px] items-center gap-2">
                      <span className="truncate text-xs">{word.word}</span>
                      <label className="text-[9px] text-muted-foreground">Início<input type="number" step="0.01" inputMode="decimal" value={word.start.toFixed(2)} onChange={(event) => onChange({ ...clip, wordTimings: adjustTimedWord(effectiveWords, wordIndex, "start", Number(event.target.value), clip.start, clip.end) })} className="mt-1 h-8 w-full rounded-md border border-border bg-background px-1 text-xs text-foreground" /></label>
                      <label className="text-[9px] text-muted-foreground">Fim<input type="number" step="0.01" inputMode="decimal" value={word.end.toFixed(2)} onChange={(event) => onChange({ ...clip, wordTimings: adjustTimedWord(effectiveWords, wordIndex, "end", Number(event.target.value), clip.start, clip.end) })} className="mt-1 h-8 w-full rounded-md border border-border bg-background px-1 text-xs text-foreground" /></label>
                    </div>
                  ))}
                </div>
              </div>
            )) : <p className="text-sm text-muted-foreground">Nenhuma fala reconhecida neste corte.</p>}
          </div>
          <p className="text-[11px] text-muted-foreground">Selecione um bloco na timeline para posicionar a prévia. Ajuste início/fim em centésimos de segundo; os blocos vizinhos não se sobrepõem.</p><Button type="button" variant="outline" className="w-full rounded-xl" onClick={() => onApplyStyleToAll(captionStyle)}>Aplicar este estilo a todos os cortes</Button>
        </section>

        </TabsContent>
          <TabsContent value="enquadramento" className="space-y-5 pt-2">
            <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
          <div className="grid grid-cols-2 gap-3">
            {(["start", "end"] as const).map((edge) => (
              <div key={edge}>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  {edge === "start" ? "Início" : "Fim"}
                </p>
                <div className="mt-1 flex items-center gap-1">
                  <Button variant="pill" size="icon" aria-label="Menos 1 segundo" onClick={() => nudge(edge, -1)}>
                    <Minus />
                  </Button>
                  <span className="flex-1 text-center font-mono text-sm">{formatTime(clip[edge])}</span>
                  <Button variant="pill" size="icon" aria-label="Mais 1 segundo" onClick={() => nudge(edge, 1)}>
                    <Plus />
                  </Button>
                </div>
              </div>
            ))}
          </div>
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Enquadramento</p>
            <label className="mt-2 block text-xs text-muted-foreground">Modo da câmera<select aria-label="Modo de enquadramento" value={framingMode} onChange={(event) => onChange({ ...clip, framingMode: event.target.value as ClipFramingMode, videoMode: event.target.value === "focus" ? "cropped" : videoMode === "cropped" ? "blurred" : videoMode })} className="mt-1 h-10 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"><option value="full">Composição total · preserva a cena inteira</option><option value="focus">Foco no assunto · preenche o vertical</option></select></label>
            <p className="mt-2 text-[10px] text-muted-foreground">{isFullComposition ? "A cena inteira fica visível, com barras de composição discretas. O recorte horizontal é ignorado neste modo." : "Use o controle para deslocar o foco horizontal e adicionar movimento entre pontos da piada."}</p>{isFullComposition ? <Button type="button" variant="pill" size="sm" className="mt-3" onClick={() => onChange({ ...clip, framingMode: "focus", videoMode: "cropped" })}>Trocar para Recortado</Button> : null}<p className="mt-3 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground">Dica: arraste o vídeo na prévia para reposicionar o enquadramento da cena atual.</p><div className="mt-3 flex flex-wrap gap-2" aria-label="Posições rápidas do enquadramento"><Button type="button" variant="pill" size="sm" disabled={isFullComposition} onClick={() => updateActiveScene({ offsetX: -35 })}>Esquerda</Button><Button type="button" variant="pill" size="sm" disabled={isFullComposition} onClick={() => updateActiveScene({ offsetX: 0, offsetY: 0 })}>Centrar (zerar posição)</Button><Button type="button" variant="pill" size="sm" disabled={isFullComposition} onClick={() => updateActiveScene({ offsetX: 35 })}>Direita</Button></div>
            <Slider
              className="mt-3"
              value={[cropX]}
              min={0}
              max={100}
              step={1}
              disabled={isFullComposition}
              onValueChange={([value]) => {
                const x = value ?? 50;
                const at = Math.round(time * 10) / 10;
                if (cropKeyframes.length > 0) {
                  const existing = cropKeyframes.find((frame) => Math.abs(frame.at - at) < 0.15);
                  if (!existing && cropKeyframes.length >= 20) { toast.error("O limite é de 20 keyframes por corte."); return; }
                  const next = [...cropKeyframes.filter((frame) => Math.abs(frame.at - at) >= 0.15), { ...(existing ?? {}), at, x }].sort((a, b) => a.at - b.at);
                  onChange({ ...clip, cropKeyframes: next });
                } else updateActiveScene({ offsetX: x - 50 });
              }}
              aria-label="Posição horizontal"
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[10px] text-muted-foreground">{isFullComposition ? "Composição total ativa" : `Posição atual: ${Math.round(cropX)}%`}</span>
              <Button type="button" size="sm" variant="outline" disabled={isFullComposition} onClick={() => {
                const at = Math.round(time * 10) / 10;
                const existing = cropKeyframes.find((frame) => Math.abs(frame.at - at) < 0.15);
                if (!existing && cropKeyframes.length >= 20) { toast.error("O limite é de 20 keyframes por corte."); return; }
                const next = [...cropKeyframes.filter((frame) => Math.abs(frame.at - at) >= 0.15), { ...(existing ?? {}), at, x: cropX }].sort((a, b) => a.at - b.at);
                onChange({ ...clip, cropKeyframes: next });
                toast.success("Keyframe de enquadramento adicionado.");
              }}>Adicionar keyframe</Button>
            </div>
            <div className="rounded-2xl border border-border bg-background p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-foreground">Seguir rosto</p>
                  <p className="text-xs text-muted-foreground">
                    Gera keyframes de enquadramento que acompanham o rosto ao longo do corte.
                  </p>
                </div>
                <Switch
                  aria-label="Seguir rosto"
                  checked={faceTrackingEnabled}
                  disabled={!faceTrackingAvailable || faceTrackingRunning}
                  onCheckedChange={handleFaceTrackingToggle}
                />
              </div>
              {faceTrackingDisabledReason && (
                <p className="mt-2 text-xs text-muted-foreground">{faceTrackingDisabledReason}</p>
              )}
              {faceTrackingEnabled && (
                <div className="mt-3 space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Cerca de {estimatedFaceTrackingSamples} amostras neste corte.
                  </p>
                  {!faceTrackingRunning && (
                    <Button type="button" variant="pill" size="sm" onClick={() => void runFaceTracking()}>
                      Gerar seguimento
                    </Button>
                  )}
                  {faceTrackingRunning && (
                    <div className="space-y-2">
                      {faceTrackingProgress ? (
                        <div className="space-y-1">
                          <div
                            role="progressbar"
                            aria-valuenow={faceTrackingProgress.percent}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-2 w-full overflow-hidden rounded-full bg-muted"
                          >
                            <div
                              className="h-full rounded-full bg-primary"
                              style={{ width: faceTrackingProgress.percent + "%" }}
                            />
                          </div>
                          <p className="text-xs text-muted-foreground">
                            quadro {faceTrackingProgress.sampled} de {faceTrackingProgress.total} · {faceTrackingProgress.facesFound} rostos encontrados
                          </p>
                        </div>
                      ) : (
                        <p className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Carregando detector de rosto…
                        </p>
                      )}
                      <Button type="button" variant="outline" size="sm" onClick={cancelFaceTracking}>
                        Cancelar
                      </Button>
                    </div>
                  )}
                  {faceTrackingSummary && (
                    <p className="text-xs text-muted-foreground">{faceTrackingSummary}</p>
                  )}
                  {faceTrackingError && (
                    <p className="text-xs text-destructive">{faceTrackingError}</p>
                  )}
                </div>
              )}
              {faceTrackingConfirmReplace && (
                <div className="mt-3 rounded-xl border border-border bg-surface p-3">
                  <p className="text-xs text-foreground">
                    Substituir os {cropKeyframes.length} keyframes manuais pelos gerados?
                  </p>
                  <div className="mt-2 flex gap-2">
                    <Button
                      type="button"
                      variant="signal"
                      size="sm"
                      onClick={() => {
                        setFaceTrackingConfirmReplace(false);
                        setFaceTrackingEnabled(true);
                        void runFaceTracking();
                      }}
                    >
                      Substituir
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setFaceTrackingConfirmReplace(false)}
                    >
                      Cancelar
                    </Button>
                  </div>
                </div>
              )}
            </div>
            {cropKeyframes.filter((frame) => frame.at >= clip.start && frame.at <= clip.end).map((frame) => (
              <div key={frame.at} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span>{formatTime(frame.at - clip.start)} · {Math.round(frame.x)}%</span>
                <div className="flex items-center gap-2">
                  <select aria-label={`Movimento até ${formatTime(frame.at - clip.start)}`} value={frame.easing ?? "linear"} onChange={(event) => onChange({ ...clip, cropKeyframes: cropKeyframes.map((item) => item === frame ? { ...item, easing: event.target.value as NonNullable<typeof item.easing> } : item) })} className="h-8 rounded-md border border-border bg-background px-2 text-[11px]">
                    <option value="linear">Linear</option>
                    <option value="ease-in-out">Suave</option>
                    <option value="hold">Parar até o ponto</option>
                  </select>
                  <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ ...clip, cropKeyframes: cropKeyframes.filter((item) => item !== frame) })} aria-label="Remover keyframe"><Trash2 className="size-3.5" /></Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        </TabsContent>
        </Tabs>
<section aria-label="Ferramentas Premium" className={"space-y-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3 sm:p-4 " + (premiumOpen ? "" : "max-lg:[&>*:not(:first-child)]:hidden")}>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="text-sm font-bold">Ferramentas Premium</h3><Button type="button" variant="pill" size="sm" className="lg:hidden" aria-expanded={premiumOpen} onClick={() => setPremiumOpen((value) => !value)}>{premiumOpen ? "Recolher" : "Mostrar"}</Button></div>
            <p className="text-xs text-muted-foreground">Recursos avançados, separados dos ajustes básicos. Ajuste primeiro em Vídeo, Legendas, Áudio, B-roll/Câmeras e Enquadramento; depois use modelos por nicho, teste de dois ganchos, capa do corte e pacote de postagem aqui.</p>
          </div>
          <NicheTemplates clip={clip} words={effectiveWords} clipCount={clipCount ?? 1} onChange={onChange} onApplyToAll={onApplyTemplateToAll} />
          <HookTest clipId={clip.id} title={clip.title} currentHook={clip.hook ?? ""} transcript={effectiveWords.map((w) => w.word).join(" ")} exportingProgress={exporting === null ? null : exporting * 100} onUseHook={(phrase) => onChange({ ...clip, hook: phrase, hookEnabled: true })} onExportVersion={(variant, phrase) => runExport({ variant, phrase })} onCancelExport={() => abort.current?.abort()} />
          <ClipCover src={src} clip={clip} previewTime={time} />
          <PostingPackage clipId={clip.id} title={clip.title} hook={clip.hook} reason={clip.reason} hashtags={clip.hashtags.map((h) => "#" + h.replace(/^#+/, ""))} transcript={effectiveWords.filter((w) => w.end > clip.start && w.start < clip.end).map((w) => w.word).join(" ")} />
        </section>
            <div className="flex shrink-0 flex-col gap-3 border-t border-white/10 bg-[#0A0822] px-1 pt-3 sm:flex-row">
          {exporting === null ? (
            <Button variant="signal" size="xl" className="flex-1" onClick={() => void runExport()}>
              <Download /> {`Exportar ${orientation === "vertical" ? "vertical" : orientation === "square" ? "quadrado" : "horizontal"}`}
            </Button>
          ) : (
            <Button variant="pill" size="xl" className="flex-1" onClick={() => abort.current?.abort()}>
              <Loader2 className="animate-spin" /> {`Exportando ${Math.round(exporting * 100)}%`} · cancelar
            </Button>
          )}
          <MotorExportButton ganchoFundo={clip.hookBackground} ganchoTexto={clip.hook} cenaLayout={clip.sceneLayout} divididaAjuste={{ splitTopOffsetX: clip.splitTopOffsetX, splitTopOffsetY: clip.splitTopOffsetY, splitTopZoom: clip.splitTopZoom, splitBottomOffsetX: clip.splitBottomOffsetX, splitBottomOffsetY: clip.splitBottomOffsetY, splitBottomZoom: clip.splitBottomZoom }} cenaTitulo={clip.sceneTitle ?? clip.title} sourceFile={sourceFile ?? null} nomeArquivo={`${clip.title.replace(/[^a-z0-9-_]/gi, "-").replace(/-+/g, "-").slice(0, 80) || "corte"}.mp4`} inicio={clip.start} fim={clip.end} formato={orientation === "vertical" ? "9:16" : orientation === "square" ? "1:1" : "16:9"} brilho={videoAdjust.brightness} contraste={videoAdjust.contrast} saturacao={videoAdjust.saturation} velocidade={videoAdjust.speed} cenas={JSON.stringify(scenes)} fundoDesfocado={blurredBackgroundActive} cues={captions ? captionCues.filter((cue) => cue.end > clip.start && cue.start < clip.end).map((cue) => ({ inicio: Math.max(0, cue.start - clip.start), fim: Math.min(clip.end, cue.end) - clip.start, texto: cue.text })) : []} disabled={exporting !== null} onExportarPeloNavegador={() => void runExport()} /> <Button variant="pill" size="xl" onClick={downloadSrt} disabled={!captionCues.length}>
            <Download /> Baixar .SRT
          </Button>
          <Button variant="pill" size="xl" onClick={copyCaption}>
            <Copy /> Copiar legenda
          </Button>
        </div>
        {exporting !== null && (
          <p className="text-xs text-muted-foreground">A exportação acontece em tempo real — mantenha esta aba visível até terminar.</p>
        )}
      </div>
    </div></div>
  );
}
