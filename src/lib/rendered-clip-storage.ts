/**
 * Browser-local storage for completed video renders.
 * Video Blobs are kept in IndexedDB, never in localStorage or project JSON.
 */
export type RenderedClipAsset = {
  id: string;
  projectId: string;
  clipId: string;
  fileName: string;
  mimeType: "video/mp4" | "video/webm";
  extension: "mp4" | "webm";
  blob: Blob;
  size: number;
  createdAt: number;
};

const DB_NAME = "corta-rendered-assets";
const DB_VERSION = 1;
const STORE_NAME = "renders";
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;

export function validateRenderedClipAsset(asset: RenderedClipAsset): void {
  if (!asset || typeof asset !== "object") throw new TypeError("Arquivo renderizado inválido.");
  for (const [label, value] of Object.entries({
    id: asset.id, projectId: asset.projectId, clipId: asset.clipId, fileName: asset.fileName,
  })) {
    if (typeof value !== "string" || !value.trim() || value.length > 240) {
      throw new TypeError(`${label} inválido no arquivo renderizado.`);
    }
  }
  if (!(asset.blob instanceof Blob) || asset.blob.size <= 0 || asset.blob.size > MAX_FILE_BYTES) {
    throw new TypeError("O vídeo renderizado está vazio ou excede o limite local de 2 GiB.");
  }
  const expected = asset.mimeType === "video/mp4" ? "mp4" : asset.mimeType === "video/webm" ? "webm" : null;
  if (!expected || asset.extension !== expected || asset.blob.type !== asset.mimeType) {
    throw new TypeError("O formato do vídeo renderizado não corresponde à extensão.");
  }
  if (asset.size !== asset.blob.size) throw new TypeError("O tamanho informado não corresponde ao arquivo.");
  if (!Number.isSafeInteger(asset.createdAt) || asset.createdAt < 0) throw new TypeError("Data do arquivo renderizado inválida.");
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador não oferece armazenamento local compatível."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    let settled = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("projectId", "projectId", { unique: false });
        store.createIndex("clipId", "clipId", { unique: false });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => {
      if (settled) { request.result.close(); return; }
      settled = true;
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Não foi possível abrir o armazenamento dos vídeos."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("O armazenamento dos vídeos está ocupado em outra aba. Feche as outras abas e tente novamente."));
    };
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha ao acessar o arquivo renderizado."));
  });
}

export async function saveRenderedClip(asset: RenderedClipAsset): Promise<void> {
  validateRenderedClipAsset(asset);
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(asset);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível salvar o vídeo renderizado."));
      transaction.onabort = () => reject(transaction.error ?? new Error("O armazenamento cancelou a gravação do vídeo."));
    });
  } catch (error) {
    if (error && typeof error === "object" && "name" in error && error.name === "QuotaExceededError") {
      throw new Error("O espaço local do navegador acabou. Exclua arquivos antigos ou baixe os vídeos antes de tentar novamente.");
    }
    throw error;
  } finally {
    db.close();
  }
}

export async function listRenderedClips(projectId: string): Promise<RenderedClipAsset[]> {
  if (typeof projectId !== "string" || !projectId.trim()) throw new TypeError("Projeto inválido.");
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const rows = await requestResult(transaction.objectStore(STORE_NAME).index("projectId").getAll(projectId));
    return (rows as RenderedClipAsset[]).filter((row) => {
      try { validateRenderedClipAsset(row); return true; } catch { return false; }
    }).sort((a, b) => a.createdAt - b.createdAt);
  } finally {
    db.close();
  }
}

export async function getRenderedClip(id: string): Promise<RenderedClipAsset | undefined> {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Arquivo renderizado inválido.");
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const row = await requestResult(transaction.objectStore(STORE_NAME).get(id)) as RenderedClipAsset | undefined;
    if (row) validateRenderedClipAsset(row);
    return row;
  } finally {
    db.close();
  }
}

export async function deleteRenderedClip(id: string): Promise<void> {
  if (typeof id !== "string" || !id.trim()) throw new TypeError("Arquivo renderizado inválido.");
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível excluir o vídeo renderizado."));
      transaction.onabort = () => reject(transaction.error ?? new Error("A exclusão do vídeo foi cancelada."));
    });
  } finally {
    db.close();
  }
}
