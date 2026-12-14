/**
 * Passo 51 — instalável no celular (PWA).
 *
 * Lógica pura (sem tocar em window/document) para decidir:
 * - se o app já está instalado/aberto como app;
 * - se o convite "Instalar no celular" deve aparecer e de que forma;
 * - se o service worker pode ser registrado neste ambiente.
 *
 * O componente (InstallAppCard) e o documento raiz (__root) só coletam
 * os sinais do navegador e chamam estas funções — assim a decisão é
 * testável sem navegador (src/lib/pwa.test.ts).
 */

export type InstallInviteMode =
  /** Já instalado (ou aberto como app): não mostrar convite. */
  | "oculto"
  /** Navegador ofereceu o prompt nativo (beforeinstallprompt capturado). */
  | "prompt-nativo"
  /** Sem prompt nativo: mostrar instrução manual em português. */
  | "manual";

export interface InstallSignals {
  /** window.matchMedia("(display-mode: standalone)").matches */
  displayModeStandalone: boolean;
  /** navigator.standalone === true (iOS Safari antigo). */
  navigatorStandalone?: boolean;
  /** Já capturamos um evento beforeinstallprompt utilizável? */
  hasInstallPrompt: boolean;
  /** O usuário já instalou nesta sessão (appinstalled / prompt aceito)? */
  installedThisSession?: boolean;
}

/** O app está rodando como instalado (tela cheia, sem barra do navegador)? */
export function isRunningAsInstalledApp(signals: {
  displayModeStandalone: boolean;
  navigatorStandalone?: boolean;
}): boolean {
  return signals.displayModeStandalone || signals.navigatorStandalone === true;
}

/**
 * Decide como mostrar o convite de instalação.
 * Nunca convida quem já está no app instalado.
 */
export function installInviteMode(signals: InstallSignals): InstallInviteMode {
  if (signals.installedThisSession) return "oculto";
  if (isRunningAsInstalledApp(signals)) return "oculto";
  return signals.hasInstallPrompt ? "prompt-nativo" : "manual";
}

export interface ServiceWorkerEnvironment {
  /** import.meta.env.PROD (build de produção/preview, não dev). */
  isProductionBuild: boolean;
  /** window.location.protocol, ex.: "https:" ou "http:". */
  protocol: string;
  /** window.location.hostname. */
  hostname: string;
  /** "serviceWorker" in navigator. */
  hasServiceWorkerSupport: boolean;
}

/**
 * Só registra o service worker em produção/preview HTTPS.
 * Em dev (Vite) ele atrapalharia o hot-reload e serviria código velho;
 * em http comum o navegador nem permite. localhost é exceção segura
 * do próprio navegador e serve para testar o build local.
 */
export function shouldRegisterServiceWorker(env: ServiceWorkerEnvironment): boolean {
  if (!env.isProductionBuild) return false;
  if (!env.hasServiceWorkerSupport) return false;
  if (env.protocol === "https:") return true;
  return env.protocol === "http:" && (env.hostname === "localhost" || env.hostname === "127.0.0.1");
}

/** Instrução manual (pt-BR) quando o navegador não oferece o prompt. */
export const MANUAL_INSTALL_STEPS: readonly string[] = [
  "Abra este site no Chrome do Android.",
  "Toque no menu ⋮ (três pontinhos, no canto superior direito).",
  "Toque em “Instalar app” — ou em “Adicionar à tela inicial”, se for essa a opção que aparecer.",
  "Confirme em “Instalar”. O ícone do Corta AI aparece na tela inicial, como um app.",
];
