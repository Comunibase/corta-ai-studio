import { afterEach, describe, expect, it, vi } from "vitest";

import {
  createLocalProjectId,
  deleteLocalProject,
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
