import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

function compile(source, globals = {}) {
  const module = { exports: {} };
  runInNewContext(ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
  } }).outputText, { module, exports: module.exports, ...globals });
  return module.exports;
}
const root = '../entry/src/main/ets/features/logs/';
const body = compile(await readFile(new URL(root + 'LogDayBody.ets', import.meta.url), 'utf8'));
const source = await readFile(new URL(root + 'components/BackupPanel.ets', import.meta.url), 'utf8');
const start = source.indexOf('  private async selectVersion(');
assert.ok(start > 0);
const method = source.slice(start, source.indexOf('\n  @Builder', start));
class ApiError extends Error {
  constructor(statusCode) { super('synthetic response loss'); this.statusCode = statusCode; }
}
const { Panel } = compile(`export class Panel { ${method} }`, { ...body, ApiError, Error });
const date = '2026-02-05';
const historical = `## ${date}\n\n历史正文。`;
const day = (content, version = 'v3') => ({ date, exists: true, version, content });
function subject(read) {
  const applied = [], busy = [], requests = [];
  const panel = new Panel();
  Object.assign(panel, { preview: { date, id: 'synthetic', currentVersion: 'v1',
    backupVersion: 'history-v1', currentContent: 'original', historicalContent: historical },
    lifecycle: 1, previewRevision: 1, webContentReady: true, conflict: false,
    selected: { id: 'synthetic', createdAt: '2026-02-05T00:00:00Z' },
    versionTime: value => value.createdAt, busy: () => false, onBeforeRestore: async () => true,
    onBusyChange: value => busy.push(value), onRestored: async value => applied.push(value),
    repository: { restore: async request => { requests.push(request); throw new ApiError(502); }, day: read } });
  return { panel, applied, busy, requests };
}

test('actual backup restore rejects a different second-writer result after a lost response', async () => {
  const state = subject(async () => ({ day: day(`## ${date}\n\n另一客户端正文。`) }));
  await state.panel.restore();
  assert.equal(state.panel.conflict, true);
  assert.equal(state.panel.restoreError, '内容已变化，请重新预览并确认后再恢复。');
  assert.equal(state.applied.length, 0);
  assert.deepEqual(state.busy, [true, false]);
  await state.panel.restore();
  assert.equal(state.requests.length, 1, 'conflict requires a new preview, not blind retry');
});

test('actual backup restore accepts only the matching readback and retains an unverifiable result', async () => {
  const matched = subject(async () => ({ day: day(historical) }));
  await matched.panel.restore();
  assert.equal(matched.applied.length, 1);
  assert.equal(matched.panel.conflict, false);
  const unknown = subject(async () => { throw new ApiError(503); });
  await unknown.panel.restore();
  assert.equal(unknown.applied.length, 0);
  assert.equal(unknown.panel.restoreError, '恢复结果未确认，请检查连接后重试。');
  assert.equal(unknown.panel.restoring, false);
  assert.equal(unknown.panel.conflict, true);
});

test('actual backup restore ignores verification arriving after its panel lifecycle ends', async () => {
  let resolve;
  const state = subject(() => new Promise(done => { resolve = done; }));
  const pending = state.panel.restore();
  while (!resolve) await Promise.resolve();
  state.panel.lifecycle++;
  resolve({ day: day(historical) });
  await pending;
  assert.equal(state.applied.length, 0);
});

test('a rejected restore cannot discard a draft even if another writer installed the same content', async () => {
  const state = subject(async () => ({ day: day(historical) }));
  state.panel.repository.restore = async () => { throw new ApiError(409); };
  await state.panel.restore();
  assert.equal(state.applied.length, 0);
  assert.equal(state.panel.conflict, true);
});

test('an identical preview neither asks to discard edits nor writes a restore', async () => {
  const state = subject(async () => ({ day: day(historical, 'v1') }));
  state.panel.preview.currentContent = historical;
  let confirmations = 0;
  state.panel.onBeforeRestore = async () => { confirmations++; return true; };
  await state.panel.restore();
  assert.equal(confirmations, 0);
  assert.equal(state.applied.length, 0);
  assert.equal(state.requests.length, 0);
  assert.deepEqual(state.busy, []);
});

test('a lost response cannot confirm a write on line endings alone', async () => {
  const state = subject(async () => ({ day: day(historical, 'v1') }));
  state.panel.preview.currentContent = historical.replaceAll('\n', '\r\n');
  await state.panel.restore();
  assert.equal(state.applied.length, 0);
  assert.equal(state.panel.conflict, true);
  await state.panel.restore();
  assert.equal(state.requests.length, 1);
});

test('cancelling a restore identifies the selected backup without writing', async () => {
  const state = subject();
  const prompts = [];
  state.panel.onBeforeRestore = async version => { prompts.push(version); return false; };
  await state.panel.restore();
  assert.deepEqual(prompts, [state.panel.selected.createdAt]);
  assert.equal(state.requests.length, 0);
  assert.deepEqual(state.busy, [true, false]);
});

test('a mismatched success response and an unavailable read require a new preview', async () => {
  const state = subject(async () => { throw new ApiError(503); });
  state.panel.repository.restore = async () => ({ day: day('other content') });
  await state.panel.restore();
  assert.equal(state.applied.length, 0);
  assert.equal(state.panel.conflict, true);
});

test('an incomplete preview cannot restore the previously selected backup and can be retried in place', async () => {
  const { panel, requests } = subject();
  panel.date = date;
  const selected = { date, id: 'newer', kind: 'write', currentContent: 'current', backupVersion: 'a'.repeat(64) };
  panel.repository.preview = async () => ({ preview: selected });
  await panel.selectVersion(selected);
  assert.match(panel.previewError, /格式异常/);
  await panel.restore();
  assert.equal(requests.length, 0);
  panel.repository.preview = async () => ({ preview: { ...selected, historicalContent: historical } });
  await panel.selectVersion(selected);
  assert.equal(panel.previewError, '');
  assert.equal(panel.preview.id, selected.id);
});

test('restore never accepts another instance with the same text or a missing identity', async () => {
  for (const previewId of ['original', undefined]) {
    for (const received of ['other', undefined, 'original']) {
      for (const lost of [false, true]) {
        const answer = { day: { ...day(historical), instanceId: received } };
        const state = subject(async () => answer);
        state.panel.instanceId = 'original';
        state.panel.preview.instanceId = previewId;
        if (!lost) state.panel.repository.restore = async request => { state.requests.push(request); return answer; };
        await state.panel.restore();
        assert.equal(state.applied.length, received === 'original' ? 1 : 0);
        assert.equal(state.requests[0].instanceId, 'original');
        assert.equal(state.panel.conflict, received !== 'original');
      }
    }
  }
});

test('restore cannot switch workspaces during confirmation or verification', async () => {
  const before = subject(async () => ({ day: day(historical) }));
  before.panel.instanceId = 'original';
  before.panel.onBeforeRestore = async () => { before.panel.instanceId = 'other'; return true; };
  await before.panel.restore();
  assert.equal(before.requests.length, 0);
  const after = subject(async () => {
    after.panel.instanceId = 'other';
    return { day: { ...day(historical), instanceId: 'original' } };
  });
  after.panel.instanceId = 'original';
  await after.panel.restore();
  assert.equal(after.applied.length, 0);
  assert.equal(after.panel.conflict, true);
});
