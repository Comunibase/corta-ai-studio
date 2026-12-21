import { useEffect, useRef, useState } from "react";
import { Download, Image as ImageIcon, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  COVER_ACCENTS,
  COVER_TEMPLATES,
  candidateFrameTimes,
  coverFileName,
  defaultCoverText,
  drawClipCover,
  loadSavedCover,
  saveSavedCover,
  type CoverAccent,
  type CoverTemplate,
} from "@/lib/clip-cover";
/** Captura um quadro da prévia (object URL local) em canvas, sem enviar nada. */ async function captureFrame(src: string, time: number, width: number): Promise<{ url: string; time: number }> {   const video = document.createElement("video");   video.muted = true;   video.playsInline = true;   video.preload = "auto";   video.src = src;   try {     await new Promise<void>((resolve, reject) => {       const timer = window.setTimeout(() => reject(new Error("tempo esgotado")), 8000);       video.onloadedmetadata = () => {         video.currentTime = Math.min(Math.max(0, time), Math.max(0, video.duration - 0.05));       };       video.onseeked = () => {         window.clearTimeout(timer);         resolve();       };       video.onerror = () => {         window.clearTimeout(timer);         reject(new Error("vídeo indisponível"));       };     });     if (!video.videoWidth || !video.videoHeight) throw new Error("quadro indisponível");     const canvas = document.createElement("canvas");     canvas.width = Math.min(width, video.videoWidth);     canvas.height = Math.round((canvas.width * video.videoHeight) / video.videoWidth);     const ctx = canvas.getContext("2d");     if (!ctx) throw new Error("canvas indisponível");     ctx.drawImage(video, 0, 0, canvas.width, canvas.height);     return { url: canvas.toDataURL("image/jpeg", 0.92), time: video.currentTime };   } finally {     video.removeAttribute("src");     video.load();   } }

/**
 * Passo 32 — capa do corte (Premium, sem bloquear uso).
 *
 * Gera imagem 1080×1920 a partir de um quadro do vídeo (atual ou
 * candidato), com o gancho no estilo da marca e zona segura das
 * plataformas. Tudo em canvas no navegador: nada é enviado a servidor.
 * A capa escolhida fica salva junto do projeto local para reabrir depois.
 */

function PremiumSeal() {
  return (
    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Premium
    </span>
  );
}

type Candidate = { time: number; url: string };

const optionClass = (active: boolean) =>
  `rounded-md border px-2 py-1.5 text-xs transition ${
    active
      ? "border-primary/70 bg-primary/15 text-foreground"
      : "border-border bg-background/60 text-muted-foreground hover:text-foreground"
  }`;

export function ClipCover({
  src,
  clip,
  previewTime,
}: {
  src: string | null | undefined;
  clip: { id: string; title: string; hook?: string | null; start: number; end: number };
  previewTime: number;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(() => defaultCoverText(clip.hook, clip.title));
  const [template, setTemplate] = useState<CoverTemplate>("baixo");
  const [accent, setAccent] = useState<CoverAccent>("gradiente");
  const [darken, setDarken] = useState(true);
  const [frameTime, setFrameTime] = useState<number | null>(null);
  const [frameImage, setFrameImage] = useState<HTMLImageElement | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [savedUrl, setSavedUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameUrlRef = useRef<string | null>(null);

  // Ao trocar de corte, restaura a capa salva junto do projeto local.
  useEffect(() => {
    const saved = loadSavedCover(clip.id);
    setText(saved?.text || defaultCoverText(clip.hook, clip.title));
    setTemplate(saved?.template ?? "baixo");
    setAccent(saved?.accent ?? "gradiente");
    setDarken(saved?.darken ?? true);
    setFrameTime(saved?.frameTime ?? null);
    setFrameImage(null);
    setCandidates([]);
    setError(null);
    setNotice(null);
    setSavedUrl(saved?.imageDataUrl ?? null);
    // clip.hook/title só semeiam o texto inicial deste corte.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clip.id]);

  // Prévia ao vivo: redesenha a capa a cada opção alterada.
  useEffect(() => {
    if (!open || !canvasRef.current) return;
    let cancelled = false;
    const draw = () => {
      if (!cancelled && canvasRef.current) {
        drawClipCover(canvasRef.current, frameImage, { text, template, accent, darken });
      }
    };
    draw();
    document.fonts?.ready.then(draw).catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [open, frameImage, text, template, accent, darken]);

  async function loadFrame(time: number) {
    if (!src) {
      setError("Nenhum quadro disponível: o vídeo deste corte ainda não foi carregado.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const shot = await captureFrame(src, time, 1080);
      const image = new Image();
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("quadro inválido"));
        image.src = shot.url;
      });
      if (frameUrlRef.current) URL.revokeObjectURL(frameUrlRef.current);
      frameUrlRef.current = shot.url;
      setFrameImage(image);
      setFrameTime(shot.time);
    } catch {
      setError("Não foi possível capturar esse quadro. O vídeo ainda está carregando? Tente de novo em instantes.");
    } finally {
      setLoading(false);
    }
  }

  async function loadCandidates() {
    if (!src) return;
    const times = candidateFrameTimes(clip.start, clip.end);
    const shots = await Promise.all(
      times.map(async (time) => {
        try {
          const shot = await captureFrame(src, time, 270);
          return { time: shot.time, url: shot.url };
        } catch {
          return null;
        }
      }),
    );
    setCandidates(shots.filter((shot): shot is Candidate => shot !== null));
  }

  function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    if (!src) {
      setError("Nenhum quadro disponível: o vídeo deste corte ainda não foi carregado.");
      return;
    }
    if (candidates.length === 0) void loadCandidates();
    if (!frameImage) void loadFrame(frameTime ?? previewTime);
  }

  function download(extension: "png" | "jpg") {
    const canvas = canvasRef.current;
    if (!canvas || !frameImage) {
      setError("Escolha um quadro antes de baixar a capa.");
      return;
    }
    drawClipCover(canvas, frameImage, { text, template, accent, darken });
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setError("Não foi possível gerar a imagem da capa neste navegador.");
          return;
        }
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = coverFileName(clip.title, extension);
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
        setNotice(`Capa baixada em ${extension.toUpperCase()} (1080×1920).`);
      },
      extension === "png" ? "image/png" : "image/jpeg",
      0.92,
    );
  }

  function save() {
    const canvas = canvasRef.current;
    if (!canvas || !frameImage) {
      setError("Escolha um quadro antes de salvar a capa.");
      return;
    }
    drawClipCover(canvas, frameImage, { text, template, accent, darken });
    const imageDataUrl = canvas.toDataURL("image/jpeg", 0.82);
    const ok = saveSavedCover(clip.id, {
      text,
      template,
      accent,
      darken,
      frameTime,
      imageDataUrl,
      savedAt: new Date().toISOString(),
    });
    if (ok) {
      setSavedUrl(imageDataUrl);
      setNotice("Capa salva junto do projeto neste navegador.");
      setError(null);
    } else {
      setError("Não foi possível salvar a capa neste navegador (espaço local cheio?). Baixe o PNG para guardar.");
    }
  }

  return (
    <div className="rounded-xl border border-border bg-card/60 p-3">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-2 text-left text-sm font-semibold text-foreground"
      >
        <ImageIcon className="h-4 w-4 text-primary" />
        Capa do corte
        <PremiumSeal />
        <span className="ml-auto text-xs font-normal text-muted-foreground">1080×1920</span>
      </button>
      {open && (
        <div className="mt-3 flex flex-wrap gap-4">
          <div className="min-w-56 flex-1 space-y-3">
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Quadro do vídeo</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="outline" disabled={loading} onClick={() => void loadFrame(previewTime)}>
                  Quadro atual da prévia
                </Button>
                {loading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
              </div>
              {candidates.length > 0 && (
                <div className="grid grid-cols-4 gap-2">
                  {candidates.map((candidate) => (
                    <button
                      key={candidate.time}
                      type="button"
                      onClick={() => void loadFrame(candidate.time)}
                      aria-pressed={frameTime === candidate.time}
                      className={`overflow-hidden rounded-md border ${
                        frameTime === candidate.time ? "border-primary" : "border-border"
                      }`}
                      title={`Quadro em ${candidate.time.toFixed(1)}s`}
                    >
                      <img src={candidate.url} alt={`Quadro candidato em ${candidate.time.toFixed(1)} segundos`} className="aspect-video w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-muted-foreground">Texto da capa</span>
              <textarea
                value={text}
                maxLength={90}
                rows={2}
                onChange={(event) => setText(event.target.value)}
                className="w-full resize-y rounded-md border border-border bg-background/60 px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary/60"
              />
            </label>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Modelo</p>
              <div className="flex flex-wrap gap-2">
                {COVER_TEMPLATES.map((item) => (
                  <button key={item.id} type="button" aria-pressed={template === item.id} onClick={() => setTemplate(item.id)} className={optionClass(template === item.id)}>
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-muted-foreground">Cor do destaque</p>
              <div className="flex flex-wrap gap-2">
                {COVER_ACCENTS.map((item) => (
                  <button key={item.id} type="button" aria-pressed={accent === item.id} onClick={() => setAccent(item.id)} className={optionClass(accent === item.id)}>
                    <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: `linear-gradient(90deg, ${item.from}, ${item.to})` }} />
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground">
              <input type="checkbox" checked={darken} onChange={(event) => setDarken(event.target.checked)} className="accent-violet-500" />
              Escurecer o fundo para destacar o texto
            </label>
            {error && (
              <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1.5 text-xs text-destructive">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="text-xs text-muted-foreground">
                {notice}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={!frameImage || loading} onClick={() => download("png")}>
                <Download className="mr-1.5 h-3.5 w-3.5" /> Baixar PNG
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={!frameImage || loading} onClick={() => download("jpg")}>
                Baixar JPG
              </Button>
              <Button type="button" size="sm" variant="outline" disabled={!frameImage || loading} onClick={save}>
                <Save className="mr-1.5 h-3.5 w-3.5" /> Salvar no projeto
              </Button>
            </div>
            {savedUrl && <p className="text-xs text-muted-foreground">Há uma capa salva deste corte neste navegador.</p>}
          </div>
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Prévia da capa</p>
            <canvas ref={canvasRef} width={1080} height={1920} className="aspect-[9/16] w-44 rounded-lg border border-border bg-[#0A0822] object-cover" aria-label="Prévia da capa do corte em 1080 por 1920" />
          </div>
        </div>
      )}
    </div>
  );
}
