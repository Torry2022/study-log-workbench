// Persist technical diagnostics through an explicit field allowlist.
export const DAY = 86_400_000;
export const EVENTS = ['app.start','app.background','app.foreground','app.stop','request.start','request.end','request.error','auth.restore','auth.accepted','auth.rejected','auth.logout','credential.found','credential.missing','credential.error','search.start','search.results','navigation.start','navigation.found','navigation.missing','storage.reset','storage.error','export.created','runtime.error'];
export const OPERATIONS = ['unknown','auth','search','logs','notes','favorites','stats','taxonomy','wiki','rag','capabilities','materials','assets','backups','models','settings','invitations','users','usage','admin','accounts','diagnostics','links','internal-links','health'];
export const PLATFORMS = ['browser','windows','harmony','server','identity'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function safeId(value) { return typeof value === 'string' && uuid.test(value) ? value.toLowerCase() : ''; }
export function operation(value) {
  if (typeof value !== 'string') return 'unknown';
  const parts = value.split('?')[0].split('/');
  const api = parts.indexOf('api');
  let name = api >= 0 ? parts[api + (parts[api + 1] === 'platform' ? 2 : 1)] : parts[0] || parts[1];
  const aliases = { ai: 'settings', providers: 'models', budgets: 'usage', records: 'usage', members: 'users', invites: 'invitations' };
  name = Object.prototype.hasOwnProperty.call(aliases, name) ? aliases[name] : name;
  return OPERATIONS.includes(name) ? name : 'unknown';
}
export function cleanEvent(value, now = Date.now()) {
  if (!value || typeof value !== 'object' || !EVENTS.includes(value.event)) return null;
  const result = { schema: 1, time: now, platform: PLATFORMS.includes(value.platform) ? value.platform : 'browser', event: value.event };
  if (typeof value.version === 'string' && /^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]{1,32})?$/.test(value.version)) result.version = value.version;
  if (OPERATIONS.includes(value.operation)) result.operation = value.operation;
  for (const key of ['requestId','flowId']) { const id = safeId(value[key]); if (id) result[key] = id; }
  for (const key of ['status','code','durationMs','count']) {
    const number = value[key];
    if (Number.isSafeInteger(number) && number >= 0 && number <= (key === 'status' ? 599 : 2147483647)) result[key] = number;
  }
  return result;
}
export function prune(rows, days, maxBytes, now = Date.now()) {
  const clean = [];
  const encoder = new TextEncoder();
  let bytes = 2;
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    if (!Number.isSafeInteger(row?.time) || row.time < now - days * DAY || row.time > now + 60_000) continue;
    const item = cleanEvent(row, row.time);
    if (!item) continue;
    const size = encoder.encode(JSON.stringify(item)).byteLength + 1;
    if (bytes + size > maxBytes) break;
    bytes += size; clean.push(item);
  }
  return clean.reverse();
}
export function exportBundle(rows, platform, hours = 24, now = Date.now()) {
  const cutoff = [1,24,72].includes(hours) ? now - hours * 3600000 : hours === 0 ? 0 : now - DAY;
  return { schema: 1, platform: PLATFORMS.includes(platform) ? platform : 'browser', exportedAt: now,
    records: rows.filter(row => row.time >= cutoff).map(row => cleanEvent(row, row.time)).filter(Boolean) };
}

// A tab owns only its unflushed events. Merge with current storage while holding
// the same lock as clear, so an idle tab cannot restore a deleted snapshot.
export function createBrowserDiagnosticStore(key) {
  const resetKey = key + ':reset';
  const locked = action => globalThis.navigator?.locks
    ? navigator.locks.request(key, action) : Promise.resolve().then(action);
  let pending = [], generation, timer, limited = false;
  function syncReset() {
    const current = localStorage.getItem(resetKey);
    if (generation !== undefined && generation !== current) pending = [];
    generation = current;
  }
  function flush() {
    clearTimeout(timer); timer = undefined;
    return locked(() => {
      let previous;
      try {
        syncReset();
        previous = localStorage.getItem(key);
      } catch {
        limited = true;
        return prune(pending, 7, 5 * 1024 * 1024);
      }
      let saved;
      try { saved = JSON.parse(previous || '[]'); } catch { saved = []; }
      const rows = prune((Array.isArray(saved) ? saved : []).concat(pending), 7, 5 * 1024 * 1024);
      try {
        const text = JSON.stringify(rows);
        if (text !== (previous ?? '[]')) localStorage.setItem(key, text);
        pending = []; limited = false;
      } catch {
        limited = true;
        // Make room without touching drafts or other application storage.
        const recent = rows.slice(Math.floor(rows.length / 2));
        try {
          localStorage.setItem(key, JSON.stringify(recent));
          pending = [];
          return recent;
        } catch { /* Retain only our pending events in memory. */ }
      }
      return rows;
    });
  }
  return {
    record(row) {
      try { syncReset(); } catch { limited = true; }
      if (pending.length >= 1000) pending.shift();
      pending.push(row);
      if (!timer) timer = setTimeout(() => { void flush().catch(() => { limited = true; }); }, 100);
    },
    flush,
    limited: () => limited,
    clear(signal) {
      return locked(() => {
        signal?.throwIfAborted();
        localStorage.removeItem(key);
        localStorage.setItem(resetKey, crypto.randomUUID());
        clearTimeout(timer); timer = undefined;
        pending = []; limited = false;
      });
    }
  };
}
