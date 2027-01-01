export type DraftKind = "log" | "note";
export type LocalDraft = {
  scope: string;
  id: string;
  kind: DraftKind;
  target: string;
  label: string;
  baseVersion: string | null;
  submitted?: string;
  baseDay?: { file: string; exists: boolean; body: string };
  body: string;
  updatedAt: number;
};
export type DraftInput = Omit<LocalDraft, "scope" | "id" | "updatedAt">;

declare global {
  interface Window {
    studyLogDrafts?: {
      list(scope: string): Promise<LocalDraft[]>;
      write(draft: LocalDraft): Promise<void>;
      remove(scope: string, id: string, updatedAt: number): Promise<void>;
    };
  }
}

let opened: Promise<IDBDatabase> | undefined;
function database() {
  return opened ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("study-log-editor-drafts", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("drafts", { keyPath: ["scope", "id"] }).createIndex("scope", "scope");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch(error => { opened = undefined; throw error; });
}

async function transaction<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    const request = operation(tx.objectStore("drafts"));
    // Queue the commit before navigation can interrupt the pending request callbacks.
    if (mode === "readwrite") tx.commit?.();
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = () => reject(tx.error ?? request.error);
    tx.onerror = () => reject(tx.error ?? request.error);
  });
}

export function readDrafts(scope: string): Promise<LocalDraft[]> {
  return window.studyLogDrafts?.list(scope) ??
    transaction("readonly", store => store.index("scope").getAll(scope));
}

const changes = new EventTarget();

export function observeDrafts(scope: string, refresh: () => void) {
  changes.addEventListener(scope, refresh);
  return () => changes.removeEventListener(scope, refresh);
}

// Each editor starts with a fresh id, including when it takes over a recovered
// draft. A different window must never turn its first write into an overwrite.
const written = new Map<string, number>();

export async function putDraft(draft: LocalDraft): Promise<void> {
  const key = JSON.stringify([draft.scope, draft.id]);
  const previous = written.get(key);
  if (previous !== undefined && draft.updatedAt <= previous) throw Error("草稿版本已变化");
  if (window.studyLogDrafts) await window.studyLogDrafts.write(draft);
  else await transaction("readwrite", store => previous === undefined ? store.add(draft) : store.put(draft));
  written.set(key, draft.updatedAt);
  changes.dispatchEvent(new Event(draft.scope));
}

export async function removeDraft(scope: string, id: string, updatedAt: number): Promise<void> {
  if (!Number.isSafeInteger(updatedAt) || updatedAt <= 0) throw Error("无法确认草稿版本");
  if (window.studyLogDrafts) await window.studyLogDrafts.remove(scope, id, updatedAt);
  else await removeStoredDraft(scope, id, updatedAt);
  const key = JSON.stringify([scope, id]);
  if (written.get(key) === updatedAt) written.delete(key);
  changes.dispatchEvent(new Event(scope));
}

async function removeStoredDraft(scope: string, id: string, updatedAt: number) {
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("drafts", "readwrite");
    const store = tx.objectStore("drafts");
    const key = [scope, id];
    const request = store.get(key);
    request.onsuccess = () => {
      if (request.result?.updatedAt === updatedAt) { store.delete(key); tx.commit?.(); }
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
}
