export type DraftKind = "log" | "note";
export type LocalDraft = {
  scope: string;
  id: string;
  kind: DraftKind;
  target: string;
  label: string;
  baseVersion: string | null;
  body: string;
  updatedAt: number;
};
export type DraftInput = Omit<LocalDraft, "scope" | "id" | "updatedAt">;

declare global {
  interface Window {
    studyLogDrafts?: {
      list(scope: string): Promise<LocalDraft[]>;
      write(draft: LocalDraft): Promise<void>;
      remove(scope: string, id: string, updatedAt?: number): Promise<void>;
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

export async function putDraft(draft: LocalDraft): Promise<void> {
  if (window.studyLogDrafts) await window.studyLogDrafts.write(draft);
  else await transaction("readwrite", store => store.put(draft));
  changes.dispatchEvent(new Event(draft.scope));
}

export async function removeDraft(scope: string, id: string, updatedAt?: number): Promise<void> {
  if (window.studyLogDrafts) {
    await window.studyLogDrafts.remove(scope, id, updatedAt);
    changes.dispatchEvent(new Event(scope));
    return;
  }
  const db = await database();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction("drafts", "readwrite");
    const store = tx.objectStore("drafts");
    const key = [scope, id];
    const remove = () => { store.delete(key); tx.commit?.(); };
    if (updatedAt === undefined) remove();
    else {
      const request = store.get(key);
      request.onsuccess = () => { if (request.result?.updatedAt === updatedAt) remove(); };
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error);
    tx.onerror = () => reject(tx.error);
  });
  changes.dispatchEvent(new Event(scope));
}
