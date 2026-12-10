"use client";
import { cleanEvent, prune, exportBundle, safeId, operation, type DiagnosticEvent } from "../public/ui/diagnostics.mjs";
import packageInfo from "../package.json" with { type: "json" };
const version = packageInfo.version;
type DesktopDiagnostics = { record(value: DiagnosticEvent): Promise<void>; read(hours: number): Promise<string>; clear(): Promise<void> };
const KEY = 'study-log:diagnostics:v1', FLOW = 'study-log:diagnostic-flow:v1';
let records: DiagnosticEvent[] = [], loaded = false, flow = '', timer: ReturnType<typeof setTimeout> | undefined;
let storageFailed = false;
function desktop(): DesktopDiagnostics | undefined {
  return typeof window === 'undefined' ? undefined : (window as unknown as { studyLogDesktop?: { diagnostics?: DesktopDiagnostics } }).studyLogDesktop?.diagnostics;
}
function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); records = prune(Array.isArray(value) ? value : [], 7, 5*1024*1024); } catch { records = []; storageFailed = true; }
  try { const saved = JSON.parse(localStorage.getItem(FLOW) || 'null');
    if (saved && typeof saved.time === 'number' && saved.time <= Date.now() && Date.now()-saved.time <= 7*86400000) flow = safeId(saved.id);
  } catch { /* Memory retains the active flow. */ }
}
function flush() {
  timer = undefined; records = prune(records, 7, 5*1024*1024);
  try { localStorage.setItem(KEY, JSON.stringify(records)); storageFailed = false; }
  catch {
    storageFailed = true;
    // Only shrink our own records when the browser's shared quota is full.
    records = records.slice(-Math.floor(records.length / 2));
    try { localStorage.setItem(KEY, JSON.stringify(records)); storageFailed = false; } catch { /* Keep the bounded memory buffer. */ }
  }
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
  records.push(row); records = prune(records, 7, 5*1024*1024);
  if (!timer) timer = setTimeout(flush, 100);
}
export async function diagnosticExport(hours = 24) {
  load();
  const native = desktop();
  if (native) return native.read(hours);
  flush();
  return JSON.stringify(exportBundle(records, 'browser', hours), null, 2);
}
export async function clearDiagnostics() {
  const native = desktop();
  if (native) await native.clear();
  if (timer) clearTimeout(timer); timer = undefined; records = []; storageFailed = false;
  try { localStorage.removeItem(KEY); localStorage.removeItem(FLOW); flow = ''; } catch { storageFailed = true; }
}
export function diagnosticStorageLimited() { return storageFailed; }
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
