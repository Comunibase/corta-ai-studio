/**
 * Server-only Cloudflare R2 configuration.
 *
 * This module validates environment values only. It does not contact Cloudflare,
 * create buckets, sign requests, or expose credentials to browser code.
 */
export type CloudflareR2Environment = {
  CLOUDFLARE_ACCOUNT_ID?: string;
  R2_ACCESS_KEY_ID?: string;
  R2_SECRET_ACCESS_KEY?: string;
  R2_BUCKET_NAME?: string;
};

export type CloudflareR2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  endpoint: string;
  region: "auto";
  forcePathStyle: true;
};

export type CloudflareR2ConfigResult =
  | { status: "not-configured"; missing: string[] }
  | { status: "ready"; config: CloudflareR2Config };

const ACCOUNT_ID_PATTERN = /^[a-f0-9]{32}$/i;
const BUCKET_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

function hasControlCharacters(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 31 || code === 127) return true;
  }
  return false;
}

export function readCloudflareR2Config(
  env: CloudflareR2Environment,
): CloudflareR2ConfigResult {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucketName = env.R2_BUCKET_NAME?.trim() ?? "";

  const missing = [
    ["CLOUDFLARE_ACCOUNT_ID", accountId],
    ["R2_ACCESS_KEY_ID", accessKeyId],
    ["R2_SECRET_ACCESS_KEY", secretAccessKey],
    ["R2_BUCKET_NAME", bucketName],
  ].filter(([, value]) => !value).flatMap(([name]) => name ? [name] : []);

  if (missing.length > 0) return { status: "not-configured", missing };

  if (!ACCOUNT_ID_PATTERN.test(accountId)) {
    throw new TypeError("CLOUDFLARE_ACCOUNT_ID inválido.");
  }
  if (
    accessKeyId.length < 8 ||
    accessKeyId.length > 128 ||
    hasControlCharacters(accessKeyId)
  ) {
    throw new TypeError("R2_ACCESS_KEY_ID inválido.");
  }
  if (
    secretAccessKey.length < 16 ||
    secretAccessKey.length > 256 ||
    hasControlCharacters(secretAccessKey)
  ) {
    throw new TypeError("R2_SECRET_ACCESS_KEY inválido.");
  }
  if (!BUCKET_PATTERN.test(bucketName) || bucketName.includes("..")) {
    throw new TypeError("R2_BUCKET_NAME inválido.");
  }

  return {
    status: "ready",
    config: {
      accountId: accountId.toLowerCase(),
      accessKeyId,
      secretAccessKey,
      bucketName,
      endpoint: `https://${accountId.toLowerCase()}.r2.cloudflarestorage.com`,
      region: "auto",
      forcePathStyle: true,
    },
  };
}
