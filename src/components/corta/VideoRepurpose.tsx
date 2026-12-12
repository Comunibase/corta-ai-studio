import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Loader2, Recycle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveUserApiKey } from "@/lib/api-keys";
import {
  CAROUSEL_HEIGHT,
  CAROUSEL_WIDTH,
  chaptersToText,
  carouselFileName,
  drawCarouselCard,
  generateVideoRepurpose,
  loadStoredRepurpose,
  parseChaptersText,
  saveStoredRepurpose,
  summaryToText,
  wordsToSegments,
  type RepurposeClipInput,
  type VideoRepurpose as VideoRepurposeData,
} from "@/lib/video-repurpose";

/**
 * Passo 37 — reaproveitar o vídeo inteiro (Premium, sem bloquear o uso).
 * Na tela de resultados: capítulos no formato do YouTube, resumo em texto e
 * carrossel de frases fortes 1080×1350. Com a chave Gemini do usuário a
 * geração sai direto do navegador (Passo 25); sem chave, versão local
 * honesta a partir dos cortes. As entregas ficam salvas junto do projeto
 * local para reabrir sem rede.
 */

function PremiumSeal() {
  return (
    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Premium
    </span>
  );
}

const fieldClass =
  "w-full rounded-xl border border-border/60 bg-background/60 px-3 py-2 text-sm leading-relaxed outline-none focus:border-violet-400/60";

export function VideoRepurpose({
  projectKey,
  fileName,
  duration,
  clips,
  words,
}: {
  projectKey: string;
  fileName?: string | undefined;
  duration?: number | undefined;
  clips: RepurposeClipInput[];
  words: { word: string; start: number; end: number }[];
}) {
  const [repurpose, setRepurpose] = useState<VideoRepurposeData | null>(null);
  const [chaptersText, setChaptersText] = useState("");
  const [summaryText, setSummaryText] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const segments = useMemo(() => wordsToSegments(words), [words]);

  useEffect(() => {
    const stored = loadStoredRepurpose(projectKey);
    setRepurpose(stored);
    setChaptersText(stored ? chaptersToText(stored.chapters, duration) : "");
    setSummaryText(stored ? summaryToText(stored) : "");
    setNotice(
      stored ? "Entregas salvas junto deste projeto, reabertas sem rede." : null,
    );
    setError(null);
  }, [projectKey, duration]);

  const persist = (next: VideoRepurposeData) => {
    setRepurpose(next);
    saveStoredRepurpose(projectKey, next);
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      const { repurpose: generated, notice: generatedNotice } =
        await generateVideoRepurpose(
          { fileName, duration, clips, segments },
          { apiKey: resolveUserApiKey("gemini") ?? undefined },
        );
      persist(generated);
      setChaptersText(chaptersToText(generated.chapters, duration));
      setSummaryText(summaryToText(generated));
      setNotice(generatedNotice);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Não consegui gerar agora. Tente de novo.",
      );
    } finally {
      setBusy(false);
    }
  };

  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      window.setTimeout(() => setCopied(null), 2000);
    } catch {
      setError("Não consegui copiar automaticamente. Selecione o texto e copie.");
    }
  };

  const commitChapters = () => {
    if (!repurpose) return;
    const chapters = parseChaptersText(chaptersText, duration);
    persist({ ...repurpose, chapters });
    setChaptersText(chaptersToText(chapters, duration));
  };

  const commitSummary = () => {
    if (!repurpose) return;
    const [summaryPart, ...rest] = summaryText.split(/\n\s*Pontos principais:\s*\n/i);
    const keyPoints = (rest.join("\n") || "")
      .split("\n")
      .map((line) => line.replace(/^[-•]\s*/, "").trim())
      .filter(Boolean);
    persist({
      ...repurpose,
      summary: (summaryPart ?? "").trim() || repurpose.summary,
      keyPoints: keyPoints.length > 0 ? keyPoints : repurpose.keyPoints,
    });
  };

  const downloadCard = (index: number) => {
    if (!repurpose) return;
    const quote = repurpose.quotes[index];
    if (!quote) return;
    const canvas = document.createElement("canvas");
    canvas.width = CAROUSEL_WIDTH;
    canvas.height = CAROUSEL_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      setError("Este navegador não conseguiu desenhar o cartão. Tente outro.");
      return;
    }
    drawCarouselCard(ctx, quote, index, repurpose.quotes.length);
    canvas.toBlob((blob) => {
      if (!blob) {
        setError("Não consegui gerar o PNG do cartão. Tente de novo.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = carouselFileName(index);
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };

  const downloadAll = () => {
    repurpose?.quotes.forEach((_, index) => {
      window.setTimeout(() => downloadCard(index), index * 350);
    });
  };

  return (
    <section className="space-y-4 rounded-3xl border border-border/60 bg-card/60 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Recycle className="h-5 w-5 text-violet-300" />
            Reaproveitar o vídeo
            <PremiumSeal />
          </h2>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Capítulos para a descrição do YouTube, resumo em texto e carrossel de
            frases fortes — tudo do mesmo vídeo já processado.
          </p>
        </div>
        <Button type="button" onClick={() => void generate()} disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {repurpose ? "Gerar de novo" : "Gerar entregas"}
        </Button>
      </div>

      {notice ? <p className="text-sm text-muted-foreground">{notice}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-red-300">
          {error}
        </p>
      ) : null}

      {repurpose ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Capítulos com tempos</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copy("chapters", chaptersText)}
              >
                {copied === "chapters" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                Copiar
              </Button>
            </div>
            <textarea
              aria-label="Capítulos com tempos"
              className={fieldClass}
              rows={8}
              value={chaptersText}
              onChange={(event) => setChaptersText(event.target.value)}
              onBlur={commitChapters}
            />
            <p className="text-xs text-muted-foreground">
              Uma linha por capítulo, começando em 00:00. Edite e cole na descrição.
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">Resumo em texto</h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void copy("summary", summaryText)}
              >
                {copied === "summary" ? (
                  <Check className="h-4 w-4" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
                Copiar
              </Button>
            </div>
            <textarea
              aria-label="Resumo em texto"
              className={fieldClass}
              rows={8}
              value={summaryText}
              onChange={(event) => setSummaryText(event.target.value)}
              onBlur={commitSummary}
            />
            <p className="text-xs text-muted-foreground">
              Serve para descrição, blog ou newsletter.
            </p>
          </div>

          <div className="space-y-3 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">
                Carrossel de frases fortes (1080×1350)
              </h3>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={downloadAll}
                disabled={repurpose.quotes.length === 0}
              >
                <Download className="h-4 w-4" />
                Baixar todas em PNG
              </Button>
            </div>
            {repurpose.quotes.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Nenhuma frase forte encontrada ainda neste projeto.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {repurpose.quotes.map((quote, index) => (
                  <article
                    key={`${quote.text}-${index}`}
                    className="flex aspect-[4/5] flex-col justify-between rounded-2xl bg-[#0A0822] p-4 text-white"
                  >
                    <span className="text-[10px] font-semibold uppercase tracking-wide text-cyan-300">
                      Frase {index + 1} de {repurpose.quotes.length}
                    </span>
                    <p className="text-base font-bold leading-snug">{quote.text}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => downloadCard(index)}
                    >
                      <Download className="h-4 w-4" />
                      PNG
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Gere as três entregas a partir da transcrição e dos cortes deste projeto.
          Com a sua chave Gemini a geração sai direto do seu navegador; sem chave,
          montamos uma versão local dos títulos e ganchos existentes.
        </p>
      )}
    </section>
  );
}
