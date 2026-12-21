import { validateLocalProject, type LocalProject } from "./local-projects";
const MAGIC = "CORT";
const PREFIX_BYTES = 12;

async function readBlobText(blob: Blob): Promise<string> {
  if (typeof blob.text === "function") return blob.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Não foi possível ler o backup."));
    reader.readAsText(blob);
  });
}
const MAX_HEADER_BYTES = 4 * 1024 * 1024;
const MAX_ARCHIVE_BYTES = 1_700 * 1024 * 1024;
const MAX_BLOBS = 128;
const BLOB_MARKER = "__cortaAiBlobRef";
type BackupHeader = { format: "CORTA_PROJECT"; version: 1; project: unknown; blobs: Array<{ size: number; type: string }> };
function isRecord(value: unknown): value is Record<string, unknown> { return value !== null && typeof value === "object" && !Array.isArray(value); }

export function exportLocalProjectBackup(project: LocalProject): Blob {
  validateLocalProject(project);
  const media: Blob[] = [];
  const serializedProject = JSON.parse(JSON.stringify(project, (_key, value: unknown) => {
    if (value instanceof Blob) return { [BLOB_MARKER]: media.push(value) - 1 };
    return value;
  })) as unknown;
  if (media.length > MAX_BLOBS) throw new RangeError("O projeto contém arquivos demais para um único backup.");
  if (media.reduce((total, blob) => total + blob.size, 0) > MAX_ARCHIVE_BYTES) throw new RangeError("O backup ultrapassa o limite de 1,7 GB.");
  const header: BackupHeader = { format: "CORTA_PROJECT", version: 1, project: serializedProject, blobs: media.map((blob) => ({ size: blob.size, type: blob.type })) };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  if (!headerBytes.byteLength || headerBytes.byteLength > MAX_HEADER_BYTES) throw new RangeError("Os metadados do projeto são grandes demais para o backup.");
  const prefix = new TextEncoder().encode(`${MAGIC}${headerBytes.byteLength.toString(16).padStart(8, "0")}`);
  return new Blob([prefix, headerBytes, ...media], { type: "application/x-corta-project" });
}

function restoreBlobReferences(value: unknown, blobs: Blob[], usageCounts: number[], depth = 0): unknown {
  if (depth > 100) throw new RangeError("Estrutura do backup muito profunda.");
  if (Array.isArray(value)) return value.map((item) => restoreBlobReferences(item, blobs, usageCounts, depth + 1));
  if (!isRecord(value)) return value;
  if (Object.prototype.hasOwnProperty.call(value, BLOB_MARKER)) {
    const index = value[BLOB_MARKER];
    if (Object.keys(value).length !== 1 || !Number.isInteger(index) || (index as number) < 0 || (index as number) >= blobs.length) throw new TypeError("Referência de mídia inválida no backup.");
    usageCounts[index as number] = (usageCounts[index as number] ?? 0) + 1;
    return blobs[index as number]!;
  }
  const restored: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === "__proto__" || key === "prototype" || key === "constructor") throw new TypeError("O backup contém uma propriedade não permitida.");
    restored[key] = restoreBlobReferences(child, blobs, usageCounts, depth + 1);
  }
  return restored;
}

export async function importLocalProjectBackup(file: Blob): Promise<LocalProject> {
  if (!(file instanceof Blob) || file.size < 8 || file.size > MAX_ARCHIVE_BYTES + MAX_HEADER_BYTES + PREFIX_BYTES) throw new RangeError("Arquivo de backup inválido ou acima de 1,7 GB.");
  const prefix = await readBlobText(file.slice(0, PREFIX_BYTES));
  if (prefix.length !== PREFIX_BYTES || prefix.slice(0, 4) !== MAGIC || !/^[0-9a-f]{8}$/i.test(prefix.slice(4))) throw new TypeError("Este arquivo não é um backup do Corta AI Studio.");
  const headerLength = Number.parseInt(prefix.slice(4), 16);
  if (headerLength <= 0 || headerLength > MAX_HEADER_BYTES || PREFIX_BYTES + headerLength > file.size) throw new RangeError("Cabeçalho do backup inválido.");
  let header: unknown;
  try { header = JSON.parse(await readBlobText(file.slice(PREFIX_BYTES, PREFIX_BYTES + headerLength))) as unknown; }
  catch { throw new TypeError("Não foi possível ler os metadados do backup."); }
  if (!isRecord(header) || header["format"] !== "CORTA_PROJECT" || header["version"] !== 1 || !Array.isArray(header["blobs"]) || header["blobs"].length > MAX_BLOBS || !("project" in header)) throw new TypeError("Formato ou versão do backup não reconhecidos.");
  let totalBytes = 0;
  for (const descriptor of header["blobs"]) {
    if (!isRecord(descriptor) || !Number.isSafeInteger(descriptor["size"]) || (descriptor["size"] as number) <= 0 || typeof descriptor["type"] !== "string" || descriptor["type"].length > 255) throw new TypeError("Lista de arquivos do backup inválida.");
    totalBytes += descriptor["size"] as number;
    if (totalBytes > MAX_ARCHIVE_BYTES) throw new RangeError("O backup ultrapassa o limite de 1,7 GB.");
  }
  const payloadStart = PREFIX_BYTES + headerLength;
  if (payloadStart + totalBytes !== file.size) throw new TypeError("O tamanho dos arquivos não corresponde ao índice do backup.");
  let offset = payloadStart;
  const blobs = header["blobs"].map((descriptor) => {
    const item = descriptor as { size: number; type: string };
    const blob = file.slice(offset, offset + item.size, item.type);
    offset += item.size;
    return blob;
  });
  const usageCounts = new Array<number>(blobs.length).fill(0);
  const project = restoreBlobReferences(header["project"], blobs, usageCounts) as LocalProject;
  if (usageCounts.some((count) => count !== 1)) {
    throw new TypeError("O índice de mídia contém arquivos não referenciados ou referências duplicadas.");
  }
  validateLocalProject(project);
  return project;
}
