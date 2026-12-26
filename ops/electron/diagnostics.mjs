import fs from 'node:fs/promises';
import path from 'node:path';

export function registerDiagnosticHandlers(ipcMain, diagnostics, trusted) {
  for (const action of ['record', 'read', 'clear']) ipcMain.handle('diagnostics:' + action, async (event, value) => {
    if (!trusted(event)) throw Error('Unauthorized');
    if (action === 'record') return diagnostics.record(value);

    // The login page and the signed-in workspace share a renderer and origin.
    const url = new URL('/study-log/api/auth/me', event.senderFrame.url);
    const response = await event.sender.session.fetch(url.href, {
      credentials: 'include', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(5000)
    });
    if (!response.ok || (await response.json())?.authenticated !== true || !trusted(event)) throw Error('Unauthorized');
    return action === 'read' ? diagnostics.read(value) : diagnostics.clear();
  });
}

export function createDiagnosticStore(directory, core, version) {
  const file = path.join(directory, 'technical-v1.json');
  let rows = [], loaded = false, queue = Promise.resolve(), pending = 0, timer;
  const prune = () => { rows = core.prune(rows, 7, 10 * 1024 * 1024); };
  const load = async () => {
    if (loaded) return;
    loaded = true;
    try {
      if ((await fs.stat(file)).size > 10 * 1024 * 1024) return;
      const value = JSON.parse(await fs.readFile(file, 'utf8'));
      rows = Array.isArray(value) ? value : []; prune();
    } catch { rows = []; }
  };
  const persist = async () => {
    prune();
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    try {
      await fs.writeFile(file + '.tmp', JSON.stringify(rows), { mode: 0o600 });
      await fs.rename(file + '.tmp', file);
    } finally { await fs.rm(file + '.tmp', { force: true }).catch(() => {}); }
  };
  const run = action => { const result = queue.then(action); queue = result.catch(() => {}); return result; };
  return {
    record(value) {
      const row = core.cleanEvent({ ...value, version, platform: 'windows' });
      if (!row || pending >= 1000) return Promise.resolve();
      pending++;
      return run(async () => { try { await load(); rows.push(row);
        if (!timer) { timer = setTimeout(() => { timer = undefined; void run(persist).catch(() => {}); }, 100); timer.unref(); }
      } finally { pending--; } });
    },
    read(hours = 24) { return run(async () => { await load(); await persist(); return JSON.stringify(core.exportBundle(rows, 'windows', hours), null, 2); }); },
    clear() {
      return run(async () => {
        await load();
        const previous = rows;
        rows = [];
        try { await persist(); }
        catch (error) { rows = previous; throw error; }
      });
    },
    flush() { return run(async () => { await load(); await persist(); }); }
  };
}
