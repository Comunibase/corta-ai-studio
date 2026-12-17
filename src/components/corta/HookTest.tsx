import { useEffect, useRef, useState } from "react";
import { Download, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { resolveUserApiKey } from "@/lib/api-keys";
import {
  HOOK_B_MAX_CHARS,
  generateSecondHook,
  hookPairError,
  loadHookB,
  localSecondHook,
  saveHookB,
  validateSecondHookPhrase,
  type HookBSource,
  type HookVariant,
} from "@/lib/hook-test";

/**
 * Passo 36 — testar dois ganchos (Premium, sem bloquear o uso).
 *
 * O Gancho A é o atual e o Gancho B é uma segunda frase em outro ângulo:
 * sugerida com a chave Gemini do usuário (Passo 25), gerada localmente
 * ou escrita à mão. O B fica guardado à parte, por corte, e só vira o
 * gancho oficial em "Usar este gancho". Exportar gera as duas versões
 * do mesmo corte reaproveitando a exportação atual do editor.
 */

function PremiumSeal() {
  return (
    <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-300">
      Premium
    </span>
  );
}

const SOURCE_LABEL: Record<HookBSource, string> = {
  ai: "sugerido com IA (sua chave Gemini)",
  local: "variação local simples, sem IA",
  manual: "escrito manualmente",
};

export function HookTest({
  clipId,
  title,
  currentHook,
  transcript,
  exportingProgress,
  onUseHook,
  onExportVersion,
  onCancelExport,
}: {
  clipId: string;
  title: string;
  currentHook: string;
  transcript: string;
  exportingProgress: number | null;
  onUseHook: (phrase: string) => void;
  onExportVersion: (variant: HookVariant, phrase: string) => Promise<boolean>;
  onCancelExport: () => void;
}) {
  const [hookA, setHookA] = useState(currentHook);
  const [hookB, setHookB] = useState("");
  const [source, setSource] = useState<HookBSource>("manual");
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [exportingVariant, setExportingVariant] = useState<HookVariant | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const cancelledRef = useRef(false);

  useEffect(() => {
    setHookA(currentHook);
  }, [currentHook]);

  useEffect(() => {
    const stored = loadHookB(clipId);
    setHookB(stored?.phrase ?? "");
    setSource(stored?.source ?? "manual");
    setHasGeminiKey(Boolean(resolveUserApiKey("gemini")));
    setNotice("");
    setError("");
    setStatus("");
  }, [clipId]);

  const busy = generating || exportingVariant !== null;
  const exportBusyElsewhere = exportingProgress !== null && exportingVariant === null;

  function applyHookB(phrase: string, nextSource: HookBSource, message: string) {
    setHookB(phrase);
    setSource(nextSource);
    saveHookB(clipId, phrase, nextSource);
    setNotice(message);
    setError("");
  }

  async function suggestWithAi() {
    setGenerating(true);
    setError("");
    try {
      const result = await generateSecondHook({
        title,
        currentHook: hookA.trim() || currentHook,
        transcript,
      });
      applyHookB(result.phrase, result.source, result.notice);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Não consegui sugerir o Gancho B agora. Escreva manualmente ou gere uma variação local.",
      );
    } finally {
      setGenerating(false);
    }
  }

  function suggestLocal() {
    try {
      const phrase = localSecondHook({ title, currentHook: hookA.trim() || currentHook, transcript });
      applyHookB(
        phrase,
        "local",
        "Variação local simples gerada a partir do título/gancho atual, sem usar IA. Edite à vontade.",
      );
    } catch {
      setError("Não consegui gerar a variação local. Escreva o Gancho B manualmente.");
    }
  }

  function useHookB() {
    try {
      const phrase = validateSecondHookPhrase(hookB, currentHook);
      onUseHook(phrase);
      setError("");
      setNotice("Pronto: o Gancho B virou o gancho oficial deste corte.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Confira o Gancho B antes de usar.");
    }
  }

  async function exportBoth() {
    const pairError = hookPairError(hookA, hookB);
    if (pairError) {
      setError(pairError);
      return;
    }
    setError("");
    cancelledRef.current = false;
    const versions: Array<{ variant: HookVariant; phrase: string }> = [
      { variant: "a", phrase: hookA.trim() },
      { variant: "b", phrase: hookB.trim() },
    ];
    for (const [index, version] of versions.entries()) {
      if (cancelledRef.current) break;
      setExportingVariant(version.variant);
      setStatus(
        `Exportando a versão ${version.variant.toUpperCase()} (${index + 1} de 2) — arquivo com final -gancho-${version.variant}…`,
      );
      const ok = await onExportVersion(version.variant, version.phrase);
      if (!ok || cancelledRef.current) {
        setExportingVariant(null);
        setStatus(
          cancelledRef.current
            ? "Exportação das duas versões cancelada. O que já baixou continua na sua pasta de downloads."
            : `A exportação parou na versão ${version.variant.toUpperCase()}. Confira a mensagem do editor e tente de novo.`,
        );
        return;
      }
    }
    setExportingVariant(null);
    setStatus("Duas versões exportadas: uma com final -gancho-a e outra com final -gancho-b.");
  }

  function cancelExportBoth() {
    cancelledRef.current = true;
    onCancelExport();
    setStatus("Cancelando a exportação das duas versões…");
  }

  const progress = Math.min(100, Math.max(0, Math.round(exportingProgress ?? 0)));

  return (
    <section
      className="space-y-3 rounded-2xl border border-border bg-surface p-4"
      aria-label="Testar dois ganchos"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold">Testar dois ganchos</h3>
        <PremiumSeal />
      </div>
      <p className="text-xs text-muted-foreground">
        Exporte o mesmo corte com duas frases de gancho e veja qual segura mais. Testar não muda o
        gancho salvo: o Gancho B fica guardado à parte e só vira o oficial se você clicar em “Usar
        este gancho”.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-xs font-medium">Gancho A (atual)</span>
          <textarea
            value={hookA}
            maxLength={HOOK_B_MAX_CHARS}
            rows={2}
            disabled={busy}
            onChange={(event) => setHookA(event.target.value)}
            placeholder="Frase atual do gancho"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <span className="block text-[11px] text-muted-foreground">
            Editar aqui só muda a versão de teste, não o gancho salvo.
          </span>
        </label>
        <label className="space-y-1">
          <span className="text-xs font-medium">Gancho B (novo ângulo)</span>
          <textarea
            value={hookB}
            maxLength={HOOK_B_MAX_CHARS}
            rows={2}
            disabled={busy}
            onChange={(event) => {
              setHookB(event.target.value);
              setSource("manual");
              saveHookB(clipId, event.target.value, "manual");
            }}
            placeholder="Escreva a segunda frase ou gere uma sugestão"
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary"
          />
          <span className="block text-[11px] text-muted-foreground">
            {hookB.trim()
              ? `Origem: ${SOURCE_LABEL[source]} · ${hookB.length}/${HOOK_B_MAX_CHARS} caracteres`
              : `Até ${HOOK_B_MAX_CHARS} caracteres, diferente do Gancho A.`}
          </span>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => void suggestWithAi()} disabled={busy}>
          {generating ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {hasGeminiKey ? "Sugerir Gancho B com IA" : "Sugerir Gancho B"}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={suggestLocal} disabled={busy}>
          Gerar variação local
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={useHookB}
          disabled={busy || !hookB.trim()}
        >
          Usar este gancho
        </Button>
      </div>
      {!hasGeminiKey ? (
        <p className="text-xs text-muted-foreground">
          Sem chave Gemini cadastrada, a sugestão usa uma variação local simples — ou escreva o
          Gancho B manualmente no campo acima.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          onClick={() => void exportBoth()}
          disabled={busy || exportBusyElsewhere}
        >
          {exportingVariant ? <Loader2 className="animate-spin" /> : <Download />}
          Exportar as duas versões
        </Button>
        {exportingVariant ? (
          <Button type="button" variant="outline" size="sm" onClick={cancelExportBoth}>
            <X /> Cancelar
          </Button>
        ) : null}
      </div>

      {exportingVariant ? (
        <div className="space-y-1" aria-live="polite">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>{status}</span>
            <span>{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-background">
            <div
              className="h-full rounded-full bg-primary transition-[width]"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      ) : status ? (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {status}
        </p>
      ) : null}
      {notice ? (
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
