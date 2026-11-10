import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createLocalProjectId,
  deleteLocalProject,\n  filterLocalProjects,\n  renameLocalProject,
  getLocalProject,
  listLocalProjects,
  saveLocalProject,
} from "./local-projects";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("local project identifiers", () => {
  it("creates unique UUID-shaped identifiers", () => {
    const first = createLocalProjectId();
    const second = createLocalProjectId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/i);
    expect(second).not.toBe(first);
  });
});

describe("local project storage availability", () => {
  it("returns a clear error when IndexedDB is unavailable", async () => {
    vi.stubGlobal("indexedDB", undefined);

    await expect(listLocalProjects()).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(getLocalProject("project-1")).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(deleteLocalProject("project-1")).rejects.toThrow(
      "Este navegador não oferece armazenamento local compatível.",
    );
    await expect(
      saveLocalProject({
        id: "project-1",
        name: "Projeto",
        fileName: "video.mp4",
        duration: 30,
        goal: "",
        segments: [],
        clips: [],
        activeId: null,
        updatedAt: Date.now(),
      }),
    ).rejects.toThrow("Este navegador não oferece armazenamento local compatível.");
  });
});

describe("local project library helpers", () => {
  const projects = [
    { id: "older", name: "Viagem", fileName: "ferias.mp4", duration: 60, goal: "", segments: [], clips: [], activeId: null, updatedAt: 10 },
    { id: "newer", name: "Entrevista", fileName: "camera.mp4", duration: 90, goal: "", segments: [], clips: [], activeId: null, updatedAt: 20 },
    { id: "youtube", name: "Canal favorito", fileName: "YouTube · abc123", sourceType: "youtube" as const, sourceUrl: "https://www.youtube.com/watch?v=abc123", duration: 0, goal: "", segments: [], clips: [], activeId: null, updatedAt: 15 },
  ];

  it("sorts newest first and searches name, filename and source URL", () => {
    expect(filterLocalProjects(projects, "").map((project) => project.id)).toEqual(["newer", "youtube", "older"]);
    expect(filterLocalProjects(projects, "FERIAS")).toHaveLength(1);
    expect(filterLocalProjects(projects, "youtube.com/watch")).toHaveLength(1);
    expect(filterLocalProjects(projects, "não existe")).toHaveLength(0);
  });

  it("does not mutate the original project array", () => {
    const original = [...projects];
    filterLocalProjects(projects, "viagem");
    expect(projects).toEqual(original);
  });
});

describe("local project rename validation", () => {
  it("rejects blank or excessively long names before opening IndexedDB", async () => {
    await expect(renameLocalProject("project-1", "   ")).rejects.toThrow("O nome deve ter entre 1 e 100 caracteres.");
    await expect(renameLocalProject("project-1", "x".repeat(101))).rejects.toThrow("O nome deve ter entre 1 e 100 caracteres.");
    await expect(renameLocalProject("", "Projeto")).rejects.toThrow("Projeto inválido.");
  });
});
