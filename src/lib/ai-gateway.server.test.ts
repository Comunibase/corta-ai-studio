import { afterEach, describe, expect, it, vi } from "vitest";

import { createLovableAiGatewayRunIdFetch } from "./ai-gateway.server";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("createLovableAiGatewayRunIdFetch", () => {
  it("supports a Headers-like adapter with forEach but no iterator", async () => {
    const received: Headers[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      received.push(new Headers(init?.headers));
      return new Response(null, {
        headers: { "X-Lovable-AIG-Run-ID": "gateway-run-123" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const adapter = {
      forEach(callback: (value: string, name: string) => void) {
        callback("application/json", "content-type");
        callback("Bearer test-token", "authorization");
      },
    } as unknown as HeadersInit;

    const gatewayFetch = createLovableAiGatewayRunIdFetch();
    await gatewayFetch.fetch("https://gateway.example/first", { headers: adapter });
    await gatewayFetch.fetch("https://gateway.example/second", { headers: adapter });

    expect(received[0]?.get("content-type")).toBe("application/json");
    expect(received[0]?.get("authorization")).toBe("Bearer test-token");
    expect(received[0]?.has("X-Lovable-AIG-Run-ID")).toBe(false);
    expect(received[1]?.get("X-Lovable-AIG-Run-ID")).toBe("gateway-run-123");
    expect(gatewayFetch.getRunId()).toBe("gateway-run-123");
  });

  it("normalizes tuple-array and plain-object headers", async () => {
    const received: Headers[] = [];
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      received.push(new Headers(init?.headers));
      return new Response(null);
    });
    vi.stubGlobal("fetch", fetchMock);

    const gatewayFetch = createLovableAiGatewayRunIdFetch("existing-run");
    await gatewayFetch.fetch("https://gateway.example/array", {
      headers: [["content-type", "application/json"]] as unknown as HeadersInit,
    });
    await gatewayFetch.fetch("https://gateway.example/object", {
      headers: { authorization: "Bearer object-token" },
    });

    expect(received[0]?.get("content-type")).toBe("application/json");
    expect(received[0]?.get("X-Lovable-AIG-Run-ID")).toBe("existing-run");
    expect(received[1]?.get("authorization")).toBe("Bearer object-token");
    expect(received[1]?.get("X-Lovable-AIG-Run-ID")).toBe("existing-run");
  });
});
