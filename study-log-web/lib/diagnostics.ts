"use client";
import { cleanEvent, createBrowserDiagnosticStore, exportBundle, safeId, operation, type DiagnosticEvent } from "../public/ui/diagnostics.mjs";
import { withBasePath } from "./base-path.ts";
import packageInfo from "../package.json" with { type: "json" };
const version = packageInfo.version;
type DesktopDiagnostics = { record(value: DiagnosticEvent): Promise<void>; read(hours: number): Promise<string>; clear(): Promise<void> };
const KEY = 'study-log:diagnostics:v1', FLOW = 'study-log:diagnostic-flow:v1';
const browser = createBrowserDiagnosticStore(KEY);
let loaded = false, flow = '';
let storageFailed = false;
function desktop(): DesktopDiagnostics | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as { studyLogDesktop?: { diagnostics?: DesktopDiagnostics } }).studyLogDesktop?.diagnostics;
}
function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try { const saved = JSON.parse(localStorage.getItem(FLOW) || 'null');
    if (saved && typeof saved.time === 'number' && saved.time <= Date.now() && Date.now()-saved.time <= 7*86400000) flow = safeId(saved.id);
  } catch { /* Memory retains the active flow. */ }
}
function flush() {
  if (!desktop()) return browser.flush().catch(() => { storageFailed = true; });
}
export async function recordLogin() {
  recordDiagnostic('auth.accepted', { operation: 'auth' });
  // A reload can discard the batch. Give it time to finish without waiting on a stalled tab.
  const pending = flush();
  if (pending) await Promise.race([pending, new Promise<void>(resolve => setTimeout(resolve, 250))]);
}
export function diagnosticFlow() { load(); if (!flow) newDiagnosticFlow(); return flow; }
export function newDiagnosticFlow() {
  flow = crypto.randomUUID();
  try { localStorage.setItem(FLOW, JSON.stringify({ id: flow, time: Date.now() })); } catch { /* Memory fallback. */ }
  return flow;
}
export function recordDiagnostic(event: string, fields: Omit<DiagnosticEvent,'event'> = {}) {
  if (typeof window === 'undefined') return;
  load();
  const native = desktop();
  const row = cleanEvent({ ...fields, version, event, flowId: fields.flowId || diagnosticFlow(), platform: native ? 'windows' : 'browser' });
  if (!row) return;
  if (native) { void native.record(row).catch(() => { storageFailed = true; }); return; }
  browser.record(row);
}
export async function hasDiagnosticSession(signal: AbortSignal): Promise<boolean> {
  // Electron performs the check in the main process. A browser check must not add events to the export.
  if (desktop()) return true;
  const response = await fetch(withBasePath('/api/auth/me'), {
    cache: 'no-store', redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5000)])
  });
  if (response.status === 401) return false;
  const session = response.ok ? await response.json() : null;
  if (typeof session?.authenticated !== 'boolean') throw Error('无法确认登录状态');
  return session.authenticated;
}
export async function diagnosticExport(hours: number, signal: AbortSignal) {
  signal.throwIfAborted();
  load();
  const native = desktop();
  const text = native ? await native.read(hours) : JSON.stringify(exportBundle(await browser.flush(), 'browser', hours), null, 2);
  signal.throwIfAborted();
  return text;
}
export async function clearDiagnostics(signal: AbortSignal) {
  signal.throwIfAborted();
  const native = desktop();
  if (native) await native.clear();
  else await browser.clear(signal);
  flow = ''; storageFailed = false;
  try { localStorage.removeItem(FLOW); } catch { storageFailed = true; }
}
export function diagnosticStorageLimited() { return storageFailed || browser.limited(); }
export function diagnosticFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const raw = typeof input === 'string' ? input : input instanceof URL ? input.pathname : new URL(input.url).pathname;
  const scope = operation(raw), requestId = crypto.randomUUID(), flowId = diagnosticFlow(), started = performance.now();
  const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
  headers.set('X-Study-Log-Request', requestId); headers.set('X-Study-Log-Trace', flowId);
  recordDiagnostic('request.start', { operation: scope, requestId, flowId });
  return fetch(input, { ...init, headers }).then(response => {
    recordDiagnostic('request.end', { operation: scope, requestId, flowId, status: response.status, durationMs: Math.round(performance.now()-started) });
    if (response.status === 401) recordDiagnostic('auth.rejected', { operation: scope, requestId, flowId, status: 401 });
    return response;
  }, error => {
    recordDiagnostic('request.error', { operation: scope, requestId, flowId, code: init?.signal?.aborted ? 1 : 2, durationMs: Math.round(performance.now()-started) });
    throw error;
  });
}
export function startDiagnostics() {
  load(); recordDiagnostic('app.start');
  const visibility = () => { recordDiagnostic(document.hidden ? 'app.background' : 'app.foreground'); flush(); };
  const hide = () => { recordDiagnostic('app.stop'); flush(); };
  const error = () => recordDiagnostic('runtime.error');
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('pagehide', hide); window.addEventListener('pageshow', visibility);
  window.addEventListener('error', error); window.addEventListener('unhandledrejection', error);
  return () => {
    document.removeEventListener('visibilitychange', visibility); window.removeEventListener('pagehide', hide);
    window.removeEventListener('pageshow', visibility); window.removeEventListener('error', error); window.removeEventListener('unhandledrejection', error);
  };
}
