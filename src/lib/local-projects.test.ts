import { describe, expect, it } from "vitest";

import { createLocalProjectId } from "./local-projects";

describe("local project identifiers", () => {
  it("creates unique UUID-shaped identifiers", () => {
    const first = createLocalProjectId();
    const second = createLocalProjectId();
    expect(first).toMatch(/^[0-9a-f-]{36}$/i);
    expect(second).not.toBe(first);
  });
});
