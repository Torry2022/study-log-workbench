import { promises as fs } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { subscribe } from "node:diagnostics_channel";
import type { IncomingMessage, ServerResponse } from "node:http";
import { cleanEvent, prune, exportBundle, safeId, operation, type DiagnosticEvent } from "../public/ui/diagnostics.mjs";

import packageInfo from "../package.json" with { type: "json" };
const version = packageInfo.version;
const root = () => process.env.DIAGNOSTICS_ROOT || path.join(process.env.BACKUP_ROOT || process.cwd(), ".diagnostics");
const limit = 50 * 1024 * 1024;
const key = Symbol.for('study-log:server-diagnostic-store:v1');
interface DiagnosticState { records: DiagnosticEvent[]; initialized: boolean; queue: Promise<void>; pending: number; timer?: ReturnType<typeof setTimeout>; }
const host = globalThis as typeof globalThis & { [key]?: DiagnosticState };
const state = host[key] ??= { records: [], initialized: false, queue: Promise.resolve(), pending: 0 };
async function load() {
  if (state.initialized) return;
  state.initialized = true;
  try {
    const file = path.join(root(), 'technical-v1.json');
    if ((await fs.stat(file)).size > limit) return;
    const value = JSON.parse(await fs.readFile(file, 'utf8'));
    state.records = prune(Array.isArray(value) ? value : [], 14, limit);
  } catch { state.records = []; }
}
async function persist() {
  state.records = prune(state.records, 14, limit);
  await fs.mkdir(root(), { recursive: true, mode: 0o700 });
  const file = path.join(root(), 'technical-v1.json'), tmp = file + '.tmp';
  try {
    await fs.writeFile(tmp, JSON.stringify(state.records), { mode: 0o600 });
    await fs.rename(tmp, file);
  } finally { await fs.rm(tmp, { force: true }).catch(() => {}); }
}
function serialize(action: () => Promise<void>) {
  state.queue = state.queue.then(action).catch(() => { /* Keep diagnostic persistence independent of user requests. */ });
  return state.queue;
}
export function recordServerDiagnostic(value: DiagnosticEvent) {
  const clean = cleanEvent({ ...value, version, platform: 'server' });
  if (!clean || state.pending >= 1000) return;
  state.pending++;
  void serialize(async () => { try { await load(); state.records.push(clean); } finally { state.pending--; } });
  if (!state.timer) { state.timer = setTimeout(() => { state.timer = undefined; void serialize(persist); }, 100); state.timer.unref(); }
}
export async function serverDiagnosticExport(hours = 24) {
  let output = '';
  await serialize(async () => { await load(); await persist(); output = JSON.stringify(exportBundle(state.records, 'server', hours), null, 2); });
  if (!output) throw new Error('Diagnostic storage unavailable');
  return output;
}
export async function clearServerDiagnostics() {
  let done = false;
  await serialize(async () => {
    await load();
    const previous = state.records;
    state.records = [];
    try { await persist(); done = true; }
    finally { if (!done) state.records = previous; }
  });
  if (!done) throw new Error('Diagnostic storage unavailable');
}
const installed = Symbol.for('study-log:server-diagnostics:v1');
export function installServerDiagnostics() {
  const globalState = globalThis as typeof globalThis & { [installed]?: boolean };
  if (globalState[installed]) return;
  globalState[installed] = true;
  subscribe('http.server.request.start', message => {
    const { request, response } = message as { request: IncomingMessage; response: ServerResponse };
    if (!/^\/(?:study-log\/)?api\//.test(request.url || '')) return;
    const requestId = safeId(request.headers['x-study-log-request']) || randomUUID();
    const flowId = safeId(request.headers['x-study-log-trace']) || requestId;
    request.headers['x-study-log-request'] = requestId; request.headers['x-study-log-trace'] = flowId;
    const scope = operation(request.url), started = Date.now();
    response.setHeader('X-Study-Log-Request', requestId);
    recordServerDiagnostic({ event: 'request.start', operation: scope, requestId, flowId });
    let finished = false;
    const finish = (aborted: boolean) => {
      if (finished) return; finished = true;
      recordServerDiagnostic({ event: aborted ? 'request.error' : 'request.end', operation: scope, requestId, flowId,
        status: aborted ? 499 : response.statusCode, durationMs: Date.now() - started });
    };
    response.once('finish', () => finish(false));
    response.once('close', () => { if (!response.writableFinished) finish(true); });
  });
  recordServerDiagnostic({ event: 'app.start' });
}
