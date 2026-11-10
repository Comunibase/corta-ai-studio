import type { Clip, Segment } from "./clips";

const DB_NAME = "corta-ai-studio-local";
const DB_VERSION = 1;
const STORE_NAME = "projects";

export type LocalProject = {
  id: string;
  name: string;
  fileName: string;
  sourceType?: "file" | "youtube";
  sourceUrl?: string;
  file?: Blob;
  duration: number;
  goal: string;
  segments: Segment[];
  clips: Clip[];
  activeId: string | null;
  updatedAt: number;
};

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
        store.createIndex("updatedAt", "updatedAt");
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      // Close stale connections so a future schema upgrade is not blocked by this tab.
      db.onversionchange = () => db.close();
      if (settled) {
        // A blocked request can still succeed after another tab closes its connection.
        db.close();
        return;
      }
      settled = true;
      resolve(db);
    };
    request.onerror = () => {
      if (settled) return;
      settled = true;
      reject(request.error ?? new Error("Não foi possível abrir a biblioteca local."));
    };
    request.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error("A biblioteca está ocupada em outra aba. Feche as outras abas e tente novamente."));
    };
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Falha ao acessar a biblioteca local."));
  });
}

export async function saveLocalProject(project: LocalProject): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(project);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível salvar o projeto."));
      transaction.onabort = () => reject(transaction.error ?? new Error("O salvamento foi cancelado."));
    });
  } catch (error) {
    if (error instanceof DOMException && (error.name === "QuotaExceededError" || error.name === "NS_ERROR_DOM_QUOTA_REACHED")) {
      throw new Error("O armazenamento deste navegador está cheio. Libere espaço ou use um vídeo menor.");
    }
    throw error;
  } finally {
    db.close();
  }
}

export async function listLocalProjects(): Promise<LocalProject[]> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readonly");
    const rows = await requestResult(transaction.objectStore(STORE_NAME).getAll()) as LocalProject[];
    return rows.sort((a, b) => b.updatedAt - a.updatedAt);
  } finally {
    db.close();
  }
}

export async function getLocalProject(id: string): Promise<LocalProject | undefined> {
  const db = await openDatabase();
  try {
    return await requestResult(db.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).get(id)) as LocalProject | undefined;
  } finally {
    db.close();
  }
}

export function filterLocalProjects(projects: LocalProject[], query: string): LocalProject[] {
  const normalized = query.trim().toLocaleLowerCase();
  return [...projects]
    .filter((project) => {
      if (!normalized) return true;
      return [project.name, project.fileName, project.sourceUrl ?? ""]
        .some((value) => value.toLocaleLowerCase().includes(normalized));
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function renameLocalProject(id: string, name: string): Promise<void> {
  const normalizedName = name.trim().replace(/\\s+/g, " ");
  if (!id.trim()) throw new Error("Projeto inválido.");
  if (!normalizedName || normalizedName.length > 100) {
    throw new Error("O nome deve ter entre 1 e 100 caracteres.");
  }

  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const request = store.get(id);
    request.onsuccess = () => {
      const project = request.result as LocalProject | undefined;
      if (!project) {
        transaction.abort();
        return;
      }
      store.put({ ...project, name: normalizedName, updatedAt: Date.now() });
    };
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível renomear o projeto."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Projeto não encontrado ou renomeação cancelada."));
    });
  } finally {
    db.close();
  }
}

export async function deleteLocalProject(id: string): Promise<void> {
  const db = await openDatabase();
  try {
    const transaction = db.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(id);
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Não foi possível excluir o projeto."));
      transaction.onabort = () => reject(transaction.error ?? new Error("A exclusão foi cancelada."));
    });
  } finally {
    db.close();
  }
}

export function createLocalProjectId(): string {
  return globalThis.crypto.randomUUID();
}
