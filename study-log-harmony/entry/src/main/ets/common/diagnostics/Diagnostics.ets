import { bundleManager } from '@kit.AbilityKit';
import { fileIo } from '@kit.CoreFileKit';
import { util } from '@kit.ArkTS';

export class DiagnosticRecord {
  schema: number = 1;
  version: string = '';
  time: number = 0;
  platform: string = 'harmony';
  event: string = '';
  operation: string = 'unknown';
  flowId: string = '';
  requestId: string = '';
  status: number = 0;
  code: number = 0;
  durationMs: number = 0;
  count: number = 0;
}
const EVENTS: string[] = ['app.start','app.background','app.foreground','app.stop','request.start','request.end','request.error',
  'auth.restore','auth.accepted','auth.rejected','auth.logout','credential.found','credential.missing','credential.error',
  'search.start','search.results','navigation.start','navigation.found','navigation.missing','storage.reset','storage.error','export.created','runtime.error'];
const OPERATIONS: string[] = ['unknown','auth','search','logs','notes','favorites','stats','taxonomy','wiki','rag','capabilities',
  'materials','assets','backups','models','settings','invitations','users','usage','admin','accounts','diagnostics','links','internal-links','health'];
const LIMIT: number = 10 * 1024 * 1024 - 128;
const AGE: number = 7 * 86400000;
function safeId(value: string): string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value) ? value : '';
}
function number(value: number): number { return Number.isSafeInteger(value) && value >= 0 && value <= 2147483647 ? value : 0; }
export function diagnosticOperation(path: string): string {
  let name = path.split('?')[0].split('/')[1];
  if (name === 'ai') name = 'settings';
  return OPERATIONS.includes(name) ? name : 'unknown';
}
export function cleanDiagnostic(value: DiagnosticRecord): DiagnosticRecord | undefined {
  if (!value || !EVENTS.includes(value.event) || !Number.isSafeInteger(value.time)) return undefined;
  const row = new DiagnosticRecord();
  row.version = typeof value.version === 'string' && /^\d+\.\d+\.\d+$/.test(value.version) ? value.version : '';
  row.time = value.time; row.event = value.event;
  row.operation = OPERATIONS.includes(value.operation) ? value.operation : 'unknown';
  row.flowId = safeId(value.flowId); row.requestId = safeId(value.requestId);
  row.status = value.status <= 599 ? number(value.status) : 0;
  row.code = number(value.code); row.durationMs = number(value.durationMs); row.count = number(value.count);
  return row;
}
class DiagnosticState { flowId: string = ''; records: DiagnosticRecord[] = []; }
class DiagnosticBundle { schema: number = 1; platform: string = 'harmony'; exportedAt: number = Date.now(); records: DiagnosticRecord[] = []; }
export class DiagnosticStore {
  private version: string = '';
  private records: DiagnosticRecord[] = [];
  private flowId: string = util.generateRandomUUID();
  private path: string = '';
  private timer: number = -1;
  limited: boolean = false;

  initialize(filesDir: string): void {
    try { this.version = bundleManager.getBundleInfoForSelfSync(bundleManager.BundleFlag.GET_BUNDLE_INFO_DEFAULT).versionName; } catch (_) {}
    this.path = filesDir + '/technical-diagnostics-v1.json';
    try {
      if (fileIo.accessSync(this.path)) {
        if (fileIo.statSync(this.path).size > LIMIT + 128) throw new Error('capacity');
        const state = JSON.parse(fileIo.readTextSync(this.path)) as DiagnosticState;
        this.flowId = safeId(state.flowId) || this.flowId;
        this.records = [];
        if (Array.isArray(state.records)) for (const candidate of state.records) {
          const row = cleanDiagnostic(candidate); if (row) this.records.push(row);
        }
      }
    } catch (_) { this.records = []; this.record('storage.reset'); }
    this.prune(); if (this.records.length === 0) this.newFlow(); this.record('app.start'); this.flush();
  }
  newFlow(): void { this.flowId = util.generateRandomUUID(); }
  newRequest(): string { return util.generateRandomUUID(); }
  currentFlow(): string { return this.flowId; }
  record(event: string, operation: string = 'unknown', status: number = 0, code: number = 0,
    durationMs: number = 0, requestId: string = '', count: number = 0, flowId: string = this.flowId): void {
    const value = new DiagnosticRecord();
    value.version = this.version; value.time = Date.now(); value.event = event; value.operation = operation; value.flowId = flowId;
    value.requestId = requestId; value.status = status; value.code = code; value.durationMs = durationMs; value.count = count;
    const row = cleanDiagnostic(value);
    if (!row) return;
    this.records.push(row);
    if (this.timer === -1 && this.path) this.timer = setTimeout(() => this.flush(), 100);
  }
  private prune(): void {
    const now = Date.now();
    this.records = this.records.filter((r: DiagnosticRecord) => r.time >= now - AGE && r.time <= now + 60000);
    let bytes = JSON.stringify(this.records).length;
    while (bytes > LIMIT && this.records.length) {
      const oldest = this.records.shift();
      if (oldest) bytes -= JSON.stringify(oldest).length + 1;
    }
  }
  flush(): void {
    if (this.timer !== -1) clearTimeout(this.timer);
    this.timer = -1; this.prune();
    if (!this.path) return;
    const state = new DiagnosticState(); state.flowId = this.flowId; state.records = this.records;
    let file: fileIo.File | undefined;
    try {
      file = fileIo.openSync(this.path + '.tmp', fileIo.OpenMode.CREATE | fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.TRUNC);
      fileIo.writeSync(file.fd, JSON.stringify(state)); fileIo.fsyncSync(file.fd); fileIo.closeSync(file); file = undefined;
      fileIo.renameSync(this.path + '.tmp', this.path); this.limited = false;
    } catch (_) { this.limited = true; }
    finally {
      if (file) { try { fileIo.closeSync(file); } catch (_) {} }
      if (this.limited) { try { if (fileIo.accessSync(this.path + '.tmp')) fileIo.unlinkSync(this.path + '.tmp'); } catch (_) {} }
    }
  }
  export(hours: number = 24, preview: boolean = false): string {
    this.flush();
    const allowed = [0,1,24,72].includes(hours) ? hours : 24;
    const cutoff = allowed ? Date.now() - allowed * 3600000 : 0;
    const state = new DiagnosticBundle();
    state.records = this.records.filter((r: DiagnosticRecord) => r.time >= cutoff);
    if (preview) state.records = state.records.slice(-50);
    return JSON.stringify(state);
  }
  clear(): void {
    const previous = this.records;
    const previousFlow = this.flowId;
    this.records = []; this.newFlow(); this.flush();
    if (this.limited) {
      this.records = previous;
      this.flowId = previousFlow;
    }
  }
}
export const diagnostics: DiagnosticStore = new DiagnosticStore();
