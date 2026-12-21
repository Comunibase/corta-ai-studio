import { useEffect, useState } from "react";
import { Loader2, Zap } from "lucide-react";
import {
  detectarMotorLocal,
  exportarPeloMotor,
  lerTokenMotorLocal,
  type MotorLocalCue,
  type MotorLocalFormato,
} from "@/lib/motor-local";

type MotorExportButtonProps = {
  sourceFile: Blob | null;
  nomeArquivo: string;
  inicio: number;
  fim: number;
  formato: MotorLocalFormato;
  fundoDesfocado: boolean; brilho?: number | undefined; contraste?: number | undefined; saturacao?: number | undefined; velocidade?: number | undefined; cenas?: string | undefined; cenaLayout?: string | undefined; divididaAjuste?: { splitTopOffsetX?: number | undefined; splitTopOffsetY?: number | undefined; splitTopZoom?: number | undefined; splitBottomOffsetX?: number | undefined; splitBottomOffsetY?: number | undefined; splitBottomZoom?: number | undefined } | undefined; cenaTitulo?: string | undefined; ganchoFundo?: string | undefined; ganchoTexto?: string | undefined;
  cues: MotorLocalCue[];
  disabled?: boolean;
  onExportarPeloNavegador: () => void;
};

/**
 * Botão "Exportar pelo motor (rápido)". Só aparece com o motor conectado e
 * com FFmpeg disponível; sem motor, o editor fica exatamente como antes.
 * Se a exportação pelo motor falhar, oferece o fluxo atual do navegador.
 */
export function MotorExportButton({
  sourceFile,
  nomeArquivo,
  inicio,
  fim,
  formato,
  fundoDesfocado, brilho, contraste, saturacao, velocidade, cenas, cenaLayout, divididaAjuste, cenaTitulo, ganchoFundo, ganchoTexto, cues,
  disabled = false,
  onExportarPeloNavegador,
}: MotorExportButtonProps) {
  const [disponivel, setDisponivel] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [concluido, setConcluido] = useState(false);

  useEffect(() => {
    let ativo = true;
    if (!lerTokenMotorLocal()) return;
    void detectarMotorLocal().then((estado) => {
      if (ativo) {
        setDisponivel(
          estado.status === "conectado" && estado.ffmpeg.disponivel,
        );
      }
    });
    return () => {
      ativo = false;
    };
  }, []);

  if (!disponivel || !sourceFile) return null;

  async function exportar() {
    if (!sourceFile || exportando) return;
    setExportando(true);
    setErro(null);
    setConcluido(false);
    try {
      const video = await exportarPeloMotor({
        arquivo: sourceFile,
        nomeArquivo,
        inicio,
        fim,
        formato,
        fundoDesfocado, brilho, contraste, saturacao, velocidade, cenas, cenaLayout, divididaAjuste, cenaTitulo, ganchoFundo, ganchoTexto, cues,
      });
      const url = URL.createObjectURL(video);
      const link = document.createElement("a");
      link.href = url;
      link.download = nomeArquivo.endsWith(".mp4")
        ? nomeArquivo
        : `${nomeArquivo}.mp4`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setConcluido(true);
    } catch (falha) {
      setErro(
        falha instanceof Error
          ? falha.message
          : "O motor não conseguiu exportar. Tente pelo navegador.",
      );
    } finally {
      setExportando(false);
    }
  }

  return (
    <span className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={() => void exportar()}
        disabled={disabled || exportando}
        className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-60"
      >
        {exportando ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <Zap className="h-3.5 w-3.5" />
        )}
        {exportando ? "Exportando pelo motor…" : "Exportar pelo motor (rápido)"}
      </button>
      {concluido ? (
        <span className="text-xs text-emerald-300" role="status">
          Vídeo exportado pelo motor.
        </span>
      ) : null}
      {erro ? (
        <span className="max-w-xs text-right text-xs text-red-300" role="alert">
          {erro}{" "}
          <button
            type="button"
            onClick={onExportarPeloNavegador}
            className="font-medium underline underline-offset-2 hover:text-red-200"
          >
            Exportar pelo navegador
          </button>
        </span>
      ) : null}
    </span>
  );
}
