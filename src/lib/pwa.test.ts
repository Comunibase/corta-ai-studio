import { describe, expect, it } from "vitest";
import {
  installInviteMode,
  isRunningAsInstalledApp,
  MANUAL_INSTALL_STEPS,
  shouldRegisterServiceWorker,
} from "./pwa";

describe("isRunningAsInstalledApp", () => {
  it("detecta display-mode standalone (Android/Chrome instalado)", () => {
    expect(isRunningAsInstalledApp({ displayModeStandalone: true })).toBe(true);
  });

  it("detecta navigator.standalone (iOS Safari)", () => {
    expect(
      isRunningAsInstalledApp({
        displayModeStandalone: false,
        navigatorStandalone: true,
      }),
    ).toBe(true);
  });

  it("no navegador comum não está instalado", () => {
    expect(isRunningAsInstalledApp({ displayModeStandalone: false })).toBe(false);
    expect(
      isRunningAsInstalledApp({
        displayModeStandalone: false,
        navigatorStandalone: false,
      }),
    ).toBe(false);
  });
});

describe("installInviteMode", () => {
  it("não mostra convite se já está instalado (standalone)", () => {
    expect(installInviteMode({ displayModeStandalone: true, hasInstallPrompt: true })).toBe(
      "oculto",
    );
  });

  it("não mostra convite depois de instalar nesta sessão", () => {
    expect(
      installInviteMode({
        displayModeStandalone: false,
        hasInstallPrompt: true,
        installedThisSession: true,
      }),
    ).toBe("oculto");
  });

  it("usa o prompt nativo quando o navegador o ofereceu", () => {
    expect(installInviteMode({ displayModeStandalone: false, hasInstallPrompt: true })).toBe(
      "prompt-nativo",
    );
  });

  it("cai para a instrução manual sem prompt nativo", () => {
    expect(installInviteMode({ displayModeStandalone: false, hasInstallPrompt: false })).toBe(
      "manual",
    );
  });
});

describe("shouldRegisterServiceWorker", () => {
  const base = {
    isProductionBuild: true,
    protocol: "https:",
    hostname: "corta-ai.example.com",
    hasServiceWorkerSupport: true,
  };

  it("registra em produção/preview HTTPS com suporte", () => {
    expect(shouldRegisterServiceWorker(base)).toBe(true);
  });

  it("nunca registra em dev, para não quebrar o hot-reload", () => {
    expect(shouldRegisterServiceWorker({ ...base, isProductionBuild: false })).toBe(false);
  });

  it("não registra sem suporte a service worker", () => {
    expect(shouldRegisterServiceWorker({ ...base, hasServiceWorkerSupport: false })).toBe(false);
  });

  it("não registra em http comum, mas aceita localhost para testar o build", () => {
    expect(
      shouldRegisterServiceWorker({
        ...base,
        protocol: "http:",
        hostname: "corta-ai.example.com",
      }),
    ).toBe(false);
    expect(
      shouldRegisterServiceWorker({
        ...base,
        protocol: "http:",
        hostname: "localhost",
      }),
    ).toBe(true);
  });
});

describe("MANUAL_INSTALL_STEPS", () => {
  it("explica o caminho do Chrome Android em português", () => {
    const texto = MANUAL_INSTALL_STEPS.join(" ");
    expect(texto).toContain("Chrome");
    expect(texto).toContain("Instalar app");
    expect(texto).toContain("Adicionar à tela inicial");
  });
});
