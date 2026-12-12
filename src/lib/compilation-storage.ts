// Persistência local do compilado (IndexedDB próprio, sem depender de link
// externo): guarda o projeto (trechos, ordem, transições, formato) junto dos
// arquivos de origem, para reabrir e exportar de novo neste navegador.

import { validateCompilation, type CompilationProject } from "./compilation";
import type { CompilationSourceFile } from "./compilation-export";

const DB_NAME = "corta-ai-compilations";
const DB_VERSION = 1;
const STORE = "compilations";

export interface StoredCompilation {
  project: CompilationProject;
  sources: CompilationSourceFile[];
}

interface StoredRecord {
  id: string;
  project: CompilationProject;
  files: { id: string; blob: Blob }[];
  updatedAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB indisponível."));
  });
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = work(transaction.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error("Falha no armazenamento local."));
        transaction.oncomplete = () => db.close();
        transaction.onerror = () => db.close();
      }),
  );
}

export async function saveCompilation(
  project: CompilationProject,
  sources: CompilationSourceFile[],
): Promise<void> {
  const validation = validateCompilation(project);
  if (!validation.ok || !validation.project) {
    throw new Error(validation.errors[0] ?? "Compilado inválido para salvar.");
  }
  const usedIds = new Set(project.segments.map((segment) => segment.sourceId));
  const record: StoredRecord = {
    id: project.id,
    project: { ...validation.project, updatedAt: Date.now() },
    files: sources
      .filter((source) => usedIds.has(source.id))
      .map((source) => ({ id: source.id, blob: source.blob })),
    updatedAt: Date.now(),
  };
  await runTransaction("readwrite", (store) => store.put(record));
}

function toStoredCompilation(record: StoredRecord | undefined): StoredCompilation | null {
  if (!record) return null;
  const validation = validateCompilation(record.project);
  if (!validation.ok || !validation.project) return null;
  return {
    project: validation.project,
    sources: (record.files ?? []).map((file) => ({ id: file.id, blob: file.blob })),
  };
}

export async function loadCompilation(id: string): Promise<StoredCompilation | null> {
  const record = await runTransaction<StoredRecord | undefined>("readonly", (store) =>
    store.get(id),
  );
  return toStoredCompilation(record);
}

export async function listCompilations(): Promise<CompilationProject[]> {
  const records = await runTransaction<StoredRecord[]>("readonly", (store) => store.getAll());
  return records
    .map((record) => toStoredCompilation(record)?.project)
    .filter((project): project is CompilationProject => Boolean(project))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function deleteCompilation(id: string): Promise<void> {
  await runTransaction("readwrite", (store) => store.delete(id));
}
