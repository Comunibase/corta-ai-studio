import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DEFAULT_CLIP_ORIENTATION, type Clip, type ClipOrientation, type TimedWord } from "@/lib/clips";
import { exportProjectClipsBatch } from "@/lib/project-batch-export";
import { deleteRenderedClip, listRenderedClips, type RenderedClipAsset } from "@/lib/rendered-clip-storage";
import type { BatchRenderProgress } from "@/lib/render-clips-batch";

export function ProjectBatchExport({ projectId, src, sourceFile, clips, words }: {
  projectId: string;
  src: string;
  sourceFile: Blob;
  clips: Clip[];
  words: TimedWord[];
}) {
  const [assets, setAssets] = useState<RenderedClipAsset[]>([]);
  const [progress, setProgress] = useState<BatchRenderProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [resolution, setResolution] = useState<720 | 1080>(1080);
  const [orientation, setOrientation] = useState<ClipOrientation>(DEFAULT_CLIP_ORIENTATION);
  const abortRef = useRef<AbortController | null>(null);

  const refresh = async () => {
    try { setAssets(await listRenderedClips(projectId)); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível carregar os vídeos exportados."); }
  };
  useEffect(() => { void refresh(); }, [projectId]);

  const run = async () => {
    if (busy || !clips.length) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    setProgress(null);
    try {
      const results = await exportProjectClipsBatch({
        projectId, src, sourceFile, clips, words, resolution, orientation, signal: controller.signal,
        onProgress: setProgress,
        onWarning: (message) => toast.warning(message),
      });
      await refresh();
      const completed = results.filter((item) => item.status === "completed").length;
      const failed = results.filter((item) => item.status === "failed").length;
      const cancelled = results.filter((item) => item.status === "cancelled").length;
      if (failed) toast.warning(`Lote encerrado: ${completed} concluído(s), ${failed} falha(s), ${cancelled} cancelado(s).`);
      else if (cancelled) toast.info(`Exportação cancelada. ${completed} arquivo(s) concluído(s).`);
      else toast.success(`${completed} vídeo(s) exportado(s) e salvo(s) na biblioteca local.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha na exportação em lote.");
    } finally {
      abortRef.current = null;
      setBusy(false);
      setProgress(null);
    }
  };

  const download = (asset: RenderedClipAsset) => {
    const url = URL.createObjectURL(asset.blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = asset.fileName;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 120_000);
  };

  const remove = async (asset: RenderedClipAsset) => {
    try { await deleteRenderedClip(asset.id); await refresh(); toast.success("Vídeo removido da biblioteca local."); }
    catch (error) { toast.error(error instanceof Error ? error.message : "Não foi possível excluir o vídeo."); }
  };

  return <section className="mb-6 space-y-3 rounded-2xl border border-primary/25 bg-primary/5 p-4" aria-label="Exportação em lote">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 className="font-bold">Exportar todos os cortes</h2><p className="text-xs text-muted-foreground">Renderização sequencial; cada arquivo é salvo neste navegador.</p></div>
      <div className="flex items-center gap-2">
        <select aria-label="Formato da exportação em lote" value={orientation} onChange={(event) => setOrientation(event.target.value as ClipOrientation)} disabled={busy} className="h-9 rounded-lg border border-border bg-background px-2 text-sm">
          <option value="vertical">Vertical · 9:16</option><option value="horizontal">Horizontal · 16:9</option>
        </select>
        <select aria-label="Resolução da exportação em lote" value={resolution} onChange={(event) => setResolution(Number(event.target.value) as 720 | 1080)} disabled={busy} className="h-9 rounded-lg border border-border bg-background px-2 text-sm">
          <option value={720}>720p</option><option value={1080}>1080p</option>
        </select>
        {busy ? <Button size="sm" variant="destructive" onClick={() => abortRef.current?.abort()}>Cancelar lote</Button> : <Button size="sm" onClick={() => void run()} disabled={!clips.length}><Download className="mr-2 size-4" />Exportar {clips.length} cortes</Button>}
      </div>
    </div>
    {busy && progress && <div role="status" aria-live="polite" className="space-y-2">
      <div className="flex items-center gap-2 text-xs"><Loader2 className="size-4 animate-spin" /><span>Corte {progress.currentIndex}/{progress.total} · {Math.round(progress.currentProgress)}% · {progress.completed} concluído(s) · {progress.failed} falha(s)</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full bg-gradient-to-r from-[#7C3AED] to-[#C026D3] transition-all" style={{ width: progress.overallProgress + "%" }} /></div>
    </div>}
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">Vídeos exportados · {assets.length}</h3>
      {assets.length ? assets.map((asset) => <div key={asset.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-background p-3">
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{asset.fileName}</p><p className="text-[11px] text-muted-foreground">{asset.extension.toUpperCase()} · {(asset.size / 1024 / 1024).toFixed(1)} MB · {new Date(asset.createdAt).toLocaleString()}</p></div>
        <Button size="sm" variant="outline" onClick={() => download(asset)}><Download className="mr-1 size-3.5" />Baixar</Button>
        <Button size="icon" variant="ghost" aria-label={`Excluir ${asset.fileName}`} onClick={() => void remove(asset)}><Trash2 className="size-4" /></Button>
      </div>) : <p className="text-xs text-muted-foreground">Nenhum vídeo renderizado neste projeto ainda.</p>}
    </div>
  </section>;
}
