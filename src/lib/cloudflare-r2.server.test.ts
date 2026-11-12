import { describe, expect, it } from "vitest";

import { readCloudflareR2Config } from "./cloudflare-r2.server";

const validEnvironment = {
  CLOUDFLARE_ACCOUNT_ID: "a".repeat(32),
  R2_ACCESS_KEY_ID: "access-key-123",
  R2_SECRET_ACCESS_KEY: "secret-key-value-that-is-long-enough",
  R2_BUCKET_NAME: "corta-ai-private",
};

describe("Cloudflare R2 environment configuration", () => {
  it("reports missing variables without attempting a connection", () => {
    expect(readCloudflareR2Config({})).toEqual({
      status: "not-configured",
      missing: [
        "CLOUDFLARE_ACCOUNT_ID",
        "R2_ACCESS_KEY_ID",
        "R2_SECRET_ACCESS_KEY",
        "R2_BUCKET_NAME",
      ],
    });
  });

  it("returns a private S3-compatible endpoint configuration when values are valid", () => {
    const result = readCloudflareR2Config(validEnvironment);
    expect(result.status).toBe("ready");
    if (result.status !== "ready") throw new Error("Expected ready configuration");

    expect(result.config).toMatchObject({
      accountId: "a".repeat(32),
      bucketName: "corta-ai-private",
      endpoint: `https://${"a".repeat(32)}.r2.cloudflarestorage.com`,
      region: "auto",
      forcePathStyle: true,
    });
    expect(result.config.secretAccessKey).toBe(validEnvironment.R2_SECRET_ACCESS_KEY);
  });

  it("trims whitespace around environment values", () => {
    const result = readCloudflareR2Config({
      ...validEnvironment,
      R2_BUCKET_NAME: "  corta-ai-private  ",
    });
    expect(result.status).toBe("ready");
    if (result.status === "ready") expect(result.config.bucketName).toBe("corta-ai-private");
  });

  it("rejects malformed account IDs and bucket names", () => {
    expect(() => readCloudflareR2Config({
      ...validEnvironment,
      CLOUDFLARE_ACCOUNT_ID: "not-an-account",
    })).toThrow("CLOUDFLARE_ACCOUNT_ID inválido.");

    for (const bucket of ["UPPERCASE", "ab", "bad bucket", "bucket..name", "-bucket", "bucket-"]) {
      expect(() => readCloudflareR2Config({
        ...validEnvironment,
        R2_BUCKET_NAME: bucket,
      })).toThrow("R2_BUCKET_NAME inválido.");
    }
  });

  it("rejects implausible access key lengths", () => {
    expect(() => readCloudflareR2Config({
      ...validEnvironment,
      R2_ACCESS_KEY_ID: "short",
    })).toThrow("R2_ACCESS_KEY_ID inválido.");

    expect(() => readCloudflareR2Config({
      ...validEnvironment,
      R2_SECRET_ACCESS_KEY: "too-short",
    })).toThrow("R2_SECRET_ACCESS_KEY inválido.");
  });

  it("rejects control characters in access key material", () => {
    expect(() => readCloudflareR2Config({
      ...validEnvironment,
      R2_ACCESS_KEY_ID: "access-key\n123",
    })).toThrow("R2_ACCESS_KEY_ID inválido.");

    expect(() => readCloudflareR2Config({
      ...validEnvironment,
      R2_SECRET_ACCESS_KEY: "secret-key-value-that-is-long-enough\u0000",
    })).toThrow("R2_SECRET_ACCESS_KEY inválido.");
  });

  it("does not accept a caller-controlled endpoint", () => {
    const result = readCloudflareR2Config({
      ...validEnvironment,
      endpoint: "https://attacker.example",
    } as typeof validEnvironment);
    expect(result.status).toBe("ready");
    if (result.status === "ready") {
      expect(result.config.endpoint).toContain(".r2.cloudflarestorage.com");
    }
  });
});
