import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';

const ts = createRequire(new URL('../../study-log-web/package.json', import.meta.url))('typescript');
const publicEdition = true;
const root = new URL('../entry/src/main/ets/', import.meta.url);
async function compile(paths, globals = {}) {
  const sources = await Promise.all(paths.map(async path =>
    (await readFile(new URL(path + '.ets', root), 'utf8')).replace(/^import .*;\r?\n/gm, '').replaceAll('@Observed', '')));
  const compiled = ts.transpileModule(sources.join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText;
  const exports = {};
  runInNewContext(compiled, { exports, Error, ...globals });
  return exports;
}
class ApiError extends Error {
  constructor(status) { super('request failed'); this.statusCode = status; }
}
const { LogSession, LogDocumentController } = await compile(
  ['LogDayBody', 'LogSession', 'LogDocumentController'].map(name => 'features/logs/' + name), { ApiError });
const date = '2025-11-01';
const fileName = '2025_学习日志.md';
const entry = (content, version = 'v1', file = fileName) => ({
  date, fileName: file, exists: content !== null, version: content === null ? null : version,
  content: '## ' + date + '\n\n' + (content ?? '')
});
function fixture(start = entry('old')) {
  const session = new LogSession();
  session.commitDocument(start, start.content.slice(15));
  const writes = [], reads = [], notices = [];
  const transport = {
    current: start,
    get: async () => { reads.push(true); return { day: transport.current }; },
    post: async (_, request) => {
      writes.push(request.baseVersion);
      transport.baseFileName = request.baseFileName;
      await transport.result();
      return { result: transport.current, day: transport.current };
    },
    result: async () => { throw new ApiError(409); }
  };
  const docs = new LogDocumentController(session,
    { day: transport.get, invalidate() {} }, { save: req => transport.post('', req), post: transport.post, get: transport.get });
  docs.bind({
    locked: () => false, lifecycle: () => 0, draftChanged() {}, notice: msg => { if (msg) notices.push(msg); },
    flushEditor: async capture => {
      const snap = { documentKey: date, text: session.text };
      if (publicEdition) return snap;
      capture(snap);
      return true;
    },
    saved: (day, body) => { if (publicEdition) session.acceptSaved(day, body); }
  });
  return { session, transport, docs, writes, reads, notices };
}

test('restored draft can follow a file revision only when this day is unchanged', async () => {
  const first = fixture();
  const { session, transport, docs, writes } = fixture(entry('old', 'v2'));
  session.restoreDraft('local', 'v1', first.session.origin);
  assert.ok(session.isDirty());
  assert.deepEqual(writes, []);
  transport.result = async () => { transport.current = entry('local', 'v3'); };
  await docs.save();
  assert.deepEqual(writes, ['v2']);
  assert.equal(transport.baseFileName, fileName);
  assert.equal(session.origin.content, transport.current.content);
  assert.equal(session.isDirty(), false);
});

test('never retries removed, newly-created, moved, changed and unverifiable drafts', async () => {
  for (const [original, latest, expected] of [
    [entry('old'), entry(null), /删除/],
    [entry(null), entry('new', 'v2'), /新建/],
    [entry('old'), entry('old', 'v2', 'new.md'), /文件变了/],
    [entry('old'), entry('new', 'v2'), /修改/],
    [null, entry('old', 'v2'), /没有编辑前/]
  ]) {
    const { session, docs, writes } = fixture(latest);
    session.restoreDraft('local', original?.version ?? null, original ? fixture(original).session.origin : undefined);
    await docs.save();
    assert.deepEqual(writes, []);
    assert.match(session.reviewMessage, expected);
    assert.equal(session.text, 'local');
    assert.equal(session.isDirty(), true);
  }
});

test('at most one retry, even if the second conflict is only another adjacent day', async () => {
  const { session, transport, docs, writes } = fixture();
  session.text = 'local';
  transport.result = async () => {
    transport.current = entry('old', writes.length === 1 ? 'v2' : 'v3');
    throw new ApiError(409);
  };
  await docs.save();
  assert.deepEqual(writes, ['v1', 'v2']);
  assert.ok(session.reviewMessage);
  assert.ok(session.isDirty());
});

test('acknowledgement loss respects hard breaks and keeps newer typing', async () => {
  const body = 'paragraph  \nnext\n    code';
  for (const actual of [body, body.replace('  \n', '\n'), body.replace('    ', '   ')]) {
    const { session, transport, docs, writes } = fixture();
    session.text = body + '\n';
    transport.result = async () => {
      session.text += 'added';
      transport.current = entry(actual, 'v2');
      throw new ApiError(0);
    };
    await docs.save();
    assert.equal(session.baseVersion, actual === body ? 'v2' : 'v1');
    assert.equal(session.text, body + '\nadded');
    assert.ok(session.isDirty());
    assert.deepEqual(writes, ['v1']);
  }
});

test('only an exact non-null file version can recover a legacy draft basis', () => {
  const { session } = fixture();
  assert.ok(session.restoreDraft('draft', 'v1'));
  assert.equal(session.reviewMessage, '');
  assert.equal(session.origin.fileName, fileName);
  for (const origin of [undefined, { date, fileName, exists: false, content: '', version: 'v0' },
    { ...session.origin, date: '2025-11-02' }]) {
    const older = fixture().session;
    assert.ok(older.restoreDraft('draft', 'v0', origin));
    assert.match(older.reviewMessage, /没有编辑前/);
  }
  const missing = fixture(entry(null)).session;
  assert.ok(missing.restoreDraft('local', null));
  assert.match(missing.reviewMessage, /没有编辑前/);
});

test('recovery recognizes an acknowledged snapshot, never newer edits, without posting', () => {
  const origin = fixture().session.origin;
  for (const text of ['local\n', 'local\nlater']) {
    const { session, writes } = fixture(entry('local', 'v2'));
    const newer = text.endsWith('later');
    assert.equal(session.restoreDraft(text, 'v1', origin, 'local\n'), newer);
    assert.equal(session.baseVersion, 'v2');
    assert.equal(session.isDirty(), newer);
    if (newer) assert.equal(session.text, text);
    assert.deepEqual(writes, []);
  }
});

test('uncertain saves are checked on demand, never replayed after a temporary outage', async () => {
  const { session, transport, docs, writes } = fixture();
  session.text = 'local';
  transport.result = async () => { transport.current = undefined; throw new ApiError(0); };
  await docs.save();
  assert.match(session.reviewMessage, /无法确认/);
  assert.equal(session.submitted, 'local');
  session.text = 'local\nlater';
  transport.current = entry('local', 'v2');
  await docs.recheck();
  assert.equal(session.text, 'local\nlater');
  assert.equal(session.baseVersion, 'v2');
  assert.equal(session.isDirty(), true);
  assert.deepEqual(writes, ['v1']);
  const other = fixture();
  other.session.text = 'draft';
  other.transport.result = async () => { other.transport.current = entry('old', 'v2'); throw new ApiError(500); };
  await other.docs.save();
  assert.deepEqual(other.writes, ['v1']);
  assert.match(other.session.reviewMessage, /无法确认/);
});

async function store() {
  const alarms = new Map(), warnings = [], files = new Map();
  let sequence = 0;
  const disk = {
    attempts: 0, fail: false, OpenMode: {}, accessSync: path => !path.endsWith('.json') || files.has(path),
    openSync: path => ({ fd: path }), writeSync(path, body) { disk.attempts++; if (disk.fail) throw Error('full'); files.set(path, body); },
    fsyncSync() {}, closeSync() {}, renameSync(from, to) { files.set(to, files.get(from)); files.delete(from); },
    unlinkSync: path => files.delete(path), readTextSync: path => files.get(path),
    listFileSync: path => [...files.keys()].filter(key => key.startsWith(path + '/')).map(key => key.slice(path.length + 1))
  };
  const { EditorDraftCapture, editorDrafts } = await compile(['common/storage/EditorDraftStore'], {
    fileIo: disk, appFeedback: { show: msg => warnings.push(msg) }, API_MODE: 'real',
    setTimeout: (fn, delay) => { alarms.set(++sequence, { fn, delay }); return sequence; },
    clearTimeout: id => alarms.delete(id)
  });
  editorDrafts.initialize({ getApplicationContext: () => ({ filesDir: 'mock' }) });
  const origin = fixture().session.origin;
  const draft = (body, scope = 'workspaceA', submitted) => ({ scope, kind: 'log', target: date, label: 'journal',
    updatedAt: 1, body, submitted, origin, baseVersion: origin.version });
  return { capture: new EditorDraftCapture(), editorDrafts, draft, disk, warnings, alarms };
}

test('first edit, in-flight snapshot, background flush and keep on leave are scoped to the same workspace', async () => {
  const { capture, editorDrafts, draft, disk, alarms } = await store();
  const read = scope => editorDrafts.find(scope, 'log', date);
  capture.update(draft('first'));
  assert.equal(read('workspaceA').body, 'first');
  capture.update(draft('second'));
  editorDrafts.flush();
  assert.equal(read('workspaceA').body, 'second');
  capture.update(draft('second', 'workspaceA', 'second'));
  assert.equal(read('workspaceA').submitted, 'second');
  capture.update(draft('later', 'workspaceA', 'second'));
  assert.equal(capture.keep('workspaceB', date), false);
  assert.equal(capture.keep('workspaceA', date), true);
  capture.clear('workspaceA', date);
  capture.update(draft('other', 'workspaceB'));
  assert.equal(read('workspaceA').body, 'later');
  assert.equal(read('workspaceA').origin.content, entry('old').content);
  assert.equal(read('workspaceB').body, 'other');
  assert.equal(alarms.size, 0);
  assert.ok(disk.attempts);
});

test('failed disk writes have a bounded retry, retain the latest pending body, block leave and cancel on discard', async () => {
  const { capture, editorDrafts, draft, disk, alarms, warnings } = await store();
  disk.fail = true;
  capture.update(draft('initial'));
  for (const delay of [1500, 3000]) {
    const timer = [...alarms.values()][0];
    assert.equal(timer.delay, delay);
    timer.fn();
  }
  assert.equal(alarms.size, 0);
  assert.equal(disk.attempts, 3);
  assert.equal(warnings.length, 1);
  capture.update(draft('latest'));
  assert.equal(capture.keep('workspaceA', date), false);
  disk.fail = false;
  editorDrafts.flush();
  assert.equal(editorDrafts.find('workspaceA', 'log', date).body, 'latest');
  assert.equal(alarms.size, 0);
  disk.fail = true;
  capture.update(draft('discard'));
  editorDrafts.flush();
  capture.abandon();
  assert.equal(alarms.size, 0);
  assert.equal(editorDrafts.find('workspaceA', 'log', date), undefined);
});

test('a different instance cannot authorize a retry even for identical text', async () => {
  const { session, transport, docs, writes, reads } = fixture();
  session.text = 'local';
  transport.result = async () => { throw Object.assign(new ApiError(409), { code: 'instance_changed' }); };
  await docs.save();
  assert.deepEqual(writes, ['v1']);
  assert.deepEqual(reads, []);
  assert.match(session.reviewMessage, /工作空间已变化/);
  assert.equal(session.text, 'local');
});

test('request includes its originating workspace identity and cannot cross a reconnect', async () => {
  const activeInstance = { namespace: 'workspace-a', capabilities: { instanceId: 'first' } };
  const { LogWriteRepository } = await compile(['features/logs/LogWriteRepository'], { activeInstance, ApiError });
  const writes = [];
  const repo = new LogWriteRepository({ put: async (_, req) => { writes.push(req.instanceId); } });
  await repo.save({ date });
  activeInstance.namespace = 'workspace-b';
  activeInstance.capabilities.instanceId = 'second';
  await assert.rejects(async () => repo.save({ date }), ApiError);
  assert.deepEqual(writes, ['first']);
});
