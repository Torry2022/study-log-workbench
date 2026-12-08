import { ApiRequestError, requestJson, workspaceRequestSignal } from "./client-http.ts";
import { workspaceStorageKey } from "./client-workspace.ts";
import type { AiOperation, AiOperationResponse } from "./ai-operation-types.ts";

const pending = new Map<string, { id: string; fingerprint: string }>();
const terminal = (operation: AiOperation) => ["completed", "failed", "cancelled"].includes(operation.state);
function checked(value: AiOperationResponse, id: string, model: string): AiOperation {
  const operation = value?.operation;
  if (!operation || operation.id !== id || operation.modelId !== model || !["queued", "running", "completed", "failed", "cancelled"].includes(operation.state))
    throw new Error("操作结果尚待确认，请重试原操作");
  return operation;
}
function delay(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 500);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

/** A lost response retains the identity; only a confirmed terminal result permits a new call. */
export async function requestAiOperation<T>(url: string, input: unknown, model: string | undefined, signal: AbortSignal): Promise<T> {
  if (model === undefined) return requestJson<T>(url, { method: "POST", body: JSON.stringify(input), signal });
  if (!model) throw new Error("请选择模型");
  const workspaceSignal = workspaceRequestSignal();
  const combined = AbortSignal.any([signal, workspaceSignal]); combined.throwIfAborted();
  const key = workspaceStorageKey("study-log:ai-operation:" + url);
  const fingerprint = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify([model, input])))))
    .map(value => value.toString(16).padStart(2, "0")).join("");
  combined.throwIfAborted();
  let previous = pending.get(key);
  if (!previous) { try { previous = JSON.parse(localStorage.getItem(key) || "null"); } catch { /* The in-memory receipt still protects this page. */ } }
  const id = previous?.fingerprint === fingerprint && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(previous.id) ? previous.id : crypto.randomUUID();
  pending.set(key, { id, fingerprint });
  try { localStorage.setItem(key, JSON.stringify({ id, fingerprint })); } catch { /* The server receipt remains authoritative. */ }
  const owned = () => key === workspaceStorageKey("study-log:ai-operation:" + url);
  const cancel = () => {
    if (signal.aborted && owned() && !workspaceSignal.aborted)
      void requestJson("/api/ai/operations/" + id + "/cancel", { method: "POST" }).catch(() => {});
  };
  combined.addEventListener("abort", cancel, { once: true });
  try {
    combined.throwIfAborted(); if (!owned()) throw new DOMException("Account changed", "AbortError");
    let operation = checked(await requestJson<AiOperationResponse>(url, { method: "POST", body: JSON.stringify(input), signal: combined,
      headers: { "X-Study-Log-Operation-Id": id, "X-Study-Log-Model": model } }), id, model);
    while (!terminal(operation)) {
      await delay(combined); if (!owned()) throw new DOMException("Account changed", "AbortError");
      operation = checked(await requestJson<AiOperationResponse>("/api/ai/operations/" + id, { signal: combined }), id, model);
    }
    combined.throwIfAborted(); if (!owned()) throw new DOMException("Account changed", "AbortError");
    if (pending.get(key)?.id === id) { pending.delete(key); try { localStorage.removeItem(key); } catch {} }
    if (operation.state !== "completed") throw new ApiRequestError(operation.error?.message || "操作已结束，请重新发起", operation.error?.status || 500, operation.error?.code);
    return operation.result as T;
  } finally { combined.removeEventListener("abort", cancel); }
}
