import { useEffect, useState } from "react";
import { CheckCircle2, Download, Smartphone } from "lucide-react";
import { installInviteMode, MANUAL_INSTALL_STEPS } from "@/lib/pwa";

/**
 * Passo 51 — convite "Instalar no celular" (PWA).
 *
 * Captura o beforeinstallprompt do Chrome Android e oferece o botão de
 * instalação nativo. Quando o navegador não oferece o prompt, mostra a
 * instrução manual em português. Se o app já está instalado (aberto em
 * display-mode standalone), não mostra nada.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

function readStandaloneSignals() {
  return {
    displayModeStandalone:
      typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches,
    navigatorStandalone:
      typeof navigator !== "undefined" &&
      (navigator as Navigator & { standalone?: boolean }).standalone === true,
  };
}

export function InstallAppCard({ className = "" }: { className?: string }) {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedThisSession, setInstalledThisSession] = useState(false);
  const [standalone, setStandalone] = useState(readStandaloneSignals);
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setStandalone(readStandaloneSignals());
    const media = window.matchMedia("(display-mode: standalone)");
    const onDisplayModeChange = () => setStandalone(readStandaloneSignals());
    media.addEventListener?.("change", onDisplayModeChange);

    const onBeforeInstallPrompt = (event: Event) => {
      // Guarda o prompt para disparar no clique do botão (gesto do usuário),
      // em vez de deixar o navegador mostrar o mini-infobar sozinho.
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalledThisSession(true);
      setInstallPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      media.removeEventListener?.("change", onDisplayModeChange);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const mode = installInviteMode({
    ...standalone,
    hasInstallPrompt: installPrompt !== null,
    installedThisSession,
  });

  if (mode === "oculto") {
    if (!installedThisSession) return null;
    return (
      <section
        aria-label="Aplicativo instalado"
        className={`flex items-center gap-3 rounded-2xl border border-emerald-300/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-100 ${className}`}
      >
        <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden />
        <p>Pronto! O Corta AI foi instalado. Abra pelo ícone na tela inicial do celular.</p>
      </section>
    );
  }

  async function handleInstall() {
    if (mode === "prompt-nativo" && installPrompt) {
      setInstalling(true);
      try {
        await installPrompt.prompt();
        const choice = await installPrompt.userChoice;
        if (choice.outcome === "accepted") setInstalledThisSession(true);
      } catch {
        // Prompt expirado/recusado pelo navegador: cai para a instrução manual.
        setShowManualSteps(true);
      } finally {
        // O evento só pode ser usado uma vez.
        setInstallPrompt(null);
        setInstalling(false);
      }
      return;
    }
    setShowManualSteps((current) => !current);
  }

  const manualVisible = mode === "manual" && showManualSteps;

  return (
    <section
      aria-label="Instalar no celular"
      className={`rounded-2xl border border-violet-300/25 bg-violet-500/10 px-4 py-4 ${className}`}
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-violet-600/30 text-violet-100">
          <Smartphone className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-white">Instalar no celular</h3>
          <p className="mt-1 text-sm leading-relaxed text-violet-100/80">
            Coloque o Corta AI Studio na tela inicial do Android, com ícone e tela cheia, como um
            app — sem passar por loja.
          </p>
          <button
            type="button"
            onClick={handleInstall}
            disabled={installing}
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-violet-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-wait disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden />
            {installing ? "Abrindo instalação…" : "Instalar no celular"}
          </button>
          {manualVisible && (
            <ol className="mt-3 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-violet-100/90">
              {MANUAL_INSTALL_STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </section>
  );
}
