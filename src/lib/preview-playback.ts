// Lógica pura do toque/play da prévia (Passo 54).
// O arrasto de ajuste captura o ponteiro para o contêiner da prévia
// (setPointerCapture), então o clique do toque é entregue ao contêiner,
// não ao vídeo nem ao botão Reproduzir. Quem decide o play/pause é o
// onClick do contêiner, filtrado por shouldTogglePreviewOnClick.

export interface PreviewClickInput {
  suppressClick: boolean;
  targetButtonLabel: string | null;
  targetIsFormControl: boolean;
}

export function shouldTogglePreviewOnClick(input: PreviewClickInput): boolean {
  if (input.suppressClick) return false;
  if (input.targetIsFormControl) return false;
  if (input.targetButtonLabel !== null && input.targetButtonLabel !== "Reproduzir") return false;
  return true;
}

export function previewSeekTarget(currentTime: number, clipStart: number, clipEnd: number): number | null {
  if (!Number.isFinite(currentTime)) return clipStart;
  if (currentTime < clipStart || currentTime >= clipEnd) return clipStart;
  return null;
}

export function playErrorMessage(errorName: string | undefined): string {
  switch (errorName) {
    case "NotAllowedError":
      return "Não foi possível dar play agora. Toque em Assistir novamente.";
    case "NotSupportedError":
      return "Este vídeo não pôde ser reproduzido neste aparelho. Tente baixar o corte ou abrir em outro navegador.";
    case "AbortError":
      return "A reprodução foi interrompida. Toque em Assistir novamente.";
    default:
      return "Não foi possível reproduzir o vídeo. Toque em Assistir novamente.";
  }
}

export function shouldRetryPlay(errorName: string | undefined, alreadyRetried: boolean): boolean {
  return (errorName === "AbortError" || errorName === "NotAllowedError") && !alreadyRetried;
}
