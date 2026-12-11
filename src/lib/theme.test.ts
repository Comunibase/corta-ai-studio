import { describe, expect, it } from "vitest";
import {
  parseThemePreference,
  readThemePreference,
  resolveTheme,
  writeThemePreference,
  type ThemeStorageLike,
} from "./theme";

function fakeStorage(initial: Record<string, string> = {}): ThemeStorageLike & {
  data: Record<string, string>;
} {
  const data: Record<string, string> = { ...initial };
  return {
    data,
    getItem: (key: string) => data[key] ?? null,
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe("resolveTheme", () => {
  it("mantém escura quando a preferência é escura", () => {
    expect(resolveTheme("dark", true)).toBe("dark");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("mantém clara quando a preferência é clara", () => {
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("light", false)).toBe("light");
  });

  it("segue o sistema quando a preferência é sistema", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
  });
});

describe("parseThemePreference", () => {
  it("aceita valores válidos", () => {
    expect(parseThemePreference("dark")).toBe("dark");
    expect(parseThemePreference("light")).toBe("light");
    expect(parseThemePreference("system")).toBe("system");
  });

  it("volta para escura em valores inválidos ou vazios", () => {
    expect(parseThemePreference(null)).toBe("dark");
    expect(parseThemePreference(undefined)).toBe("dark");
    expect(parseThemePreference("")).toBe("dark");
    expect(parseThemePreference("roxo")).toBe("dark");
    expect(parseThemePreference(42)).toBe("dark");
  });
});

describe("persistência do tema", () => {
  it("grava e lê a preferência escolhida", () => {
    const storage = fakeStorage();
    writeThemePreference("light", storage);
    expect(storage.data["corta-theme"]).toBe("light");
    expect(readThemePreference(storage)).toBe("light");
  });

  it("lê escura quando não há nada gravado", () => {
    expect(readThemePreference(fakeStorage())).toBe("dark");
  });

  it("não quebra quando o armazenamento falha", () => {
    const broken: ThemeStorageLike = {
      getItem: () => {
        throw new Error("indisponível");
      },
      setItem: () => {
        throw new Error("indisponível");
      },
    };
    expect(readThemePreference(broken)).toBe("dark");
    expect(() => writeThemePreference("system", broken)).not.toThrow();
  });
});
