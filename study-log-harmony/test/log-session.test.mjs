import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { restoredLogDraft } from '../entry/src/main/ets/features/logs/LogDraftPolicy.ts';
const bodySource = await readFile(new URL('../entry/src/main/ets/features/logs/LogDayBody.ets', import.meta.url), 'utf8');

// Execute migrated session and real page handlers, including their async guards.
const sessionSource = await readFile(new URL('../entry/src/main/ets/features/logs/LogSession.ets', import.meta.url), 'utf8');
const pageSource = await readFile(new URL('../entry/src/main/ets/features/logs/LogsReaderPage.ets', import.meta.url), 'utf8');
const sectionSource = await readFile(new URL('../entry/src/main/ets/features/logs/SearchSection.ets', import.meta.url), 'utf8');
const controllerSource = await readFile(new URL('../entry/src/main/ets/features/logs/LogDocumentController.ets', import.meta.url), 'utf8');
const handlers = ['bindDocuments', 'save', 'acceptSavedDay', 'applyRestoredDay', 'installDay', 'loadDay', 'discardDraft'].map(name => {
  const start = pageSource.search(new RegExp(`^  private (?:async )?${name}\\(`, 'm'));
  assert.ok(start >= 0);
  const end = pageSource.slice(start + 1).search(/^  (?:private |@Builder|build\()/m);
  assert.ok(end >= 0);
  return pageSource.slice(start, start + end + 1);
}).join('\n');
function subject() {
  const module = { exports: {} };
  const editorDrafts = { find: () => undefined };
  class ApiError extends Error {
    constructor(message, statusCode) { super(message); this.statusCode = statusCode; }
  }
  const source = bodySource.replace(/^import .*;\r?\n/gm, '') + sessionSource.replace(/^import .*;\r?\n/gm, '').replace('@Observed', '') + controllerSource.replace(/^import .*;\r?\n/gm, '').replace('@Observed', '') +
    sectionSource.replace(/^import .*;\r?\n/gm, '') +
    `\nexport class Page { ${handlers} }`;
  runInNewContext(ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }
  }).outputText, { module, exports: module.exports, Error, ApiError,
    appFeedback: { show() {}, dismissScope() {} }, activeInstance: { namespace: 'synthetic' }, editorDrafts, restoredLogDraft });
  const session = new module.exports.LogSession();
  session.commitDocument(day('v1'), 'baseline');
  const page = new module.exports.Page();
  Object.assign(page, { session, editorReady: true, lifecycle: 1, dayRevision: 1,
    outlineHeadings: () => [], reportDraft() {}, refreshNavigation() {}, cancelPendingImages() {},
    closeFavoriteFeedback() {}, coverLogDocument: async () => {}, closeNavigation() {},
    logNavigationFailed() {}, logDocumentReady() {}, isLogDocumentReady: () => false,
    message: error => error.message, showReadFailure() {},
    previewScrollOffsets: {}, workspaceTransition: { finish() {} },
    reads: { invalidate() {} }, bodyFromDay: day => day.content });
  page.writes = {};
  page.documents = new module.exports.LogDocumentController(session, page.reads, page.writes);
  Object.defineProperty(page, 'dayRevision', { get: () => page.documents.dayLoadRevision, set: value => { page.documents.dayLoadRevision = value; } });
  page.bindDocuments();
  return { session, page, ApiError, editorDrafts };
}
function day(version, content = 'baseline', date = '2026-02-05') {
  return { date, version, content, exists: true, fileName: 'month.md' };
}

test('server heading validation keeps the native draft and displays its message without retry reads', async () => {
  for (const [text, message] of [['# 标题', '日志正文不能使用一级标题，请改用三级至六级标题'],
    ['标题\n===', '日志正文不能使用一级标题，请改用三级至六级标题'],
    ['标题\n---', '当前日志正文不能包含二级标题；日期标题由系统维护，请改用三级标题']]) {
    const { session, page, ApiError } = subject();
    page.editor = { command: async () => ({ documentKey: session.selectedDate, text }) };
    page.writes.save = async request => {
      assert.equal(request.content, text);
      throw new ApiError(message, 400);
    };
    page.reads.day = () => assert.fail('validation rejection must not reload the saved document');
    await page.save();
    assert.equal(page.saveError, message);
    assert.equal(session.text, text);
    assert.equal(session.baseline, 'baseline');
    assert.equal(session.baseVersion, 'v1');
    assert.equal(session.isDirty(), true);
    assert.equal(page.documents.saving, false);
  }
});

test('session keeps pending editor changes dirty even before a snapshot arrives', () => {
  const { session } = subject();
  assert.equal(session.isDirty(), false);
  session.editorPending = true;
  assert.equal(session.isDirty(), true);
  session.resetEditor('baseline');
  assert.equal(session.isDirty(), false);
  session.text = 'changed';
  assert.equal(session.isDirty(), true);
});

test('save keeps an unclosed fence editable after a validation error and accepts the correction', async () => {
  const { session, page, ApiError } = subject();
  const text = '### 示例\n\n~~~md\n## 2026-02-06';
  const message = '正文第 3 行的代码块未闭合，请补上结束标记。';
  const located = [];
  page.selectedTab = () => 0;
  page.sourceMode = true;
  page.editor = {
    command: async () => ({ documentKey: session.selectedDate, text: session.text, revision: 5 }),
    locateError: (snapshot, line) => located.push([snapshot.revision, line])
  };
  page.reads.day = () => assert.fail('validation must not reload');
  session.text = text;
  page.writes.save = async () => { throw Object.assign(new ApiError(message, 400), { line: 3 }); };
  await page.save();
  assert.equal(page.saveError, message);
  assert.equal(session.text, text);
  assert.equal(session.isDirty(), true);
  assert.deepEqual(located, [[5, 3]]);
  page.writes.save = async () => {
    session.text += '\n后续输入';
    throw Object.assign(new ApiError(message, 400), { line: 3 });
  };
  await page.save();
  assert.deepEqual(located, [[5, 3]], 'do not move the caret after the draft changes');
  assert.equal(session.text, text + '\n后续输入');
  session.text = text;
  session.text += '\n~~~';
  page.writes.save = async request => {
    assert.equal(request.baseVersion, 'v1');
    assert.equal(request.content, text + '\n~~~');
    return { day: day('v2', request.content) };
  };
  await page.save();
  assert.equal(page.saveError, '');
  assert.equal(session.isDirty(), false);
  assert.equal(session.baseVersion, 'v2');
});

test('save acknowledgement retains typing that arrived after the submitted snapshot', async () => {
  const { session, page } = subject();
  let release;
  page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
  page.writes.save = () => new Promise(resolve => { release = resolve; });
  const saving = page.save();
  await new Promise(resolve => setImmediate(resolve));
  session.text = 'newer typing';
  release({ day: day('v2', 'submitted') });
  await saving;
  assert.equal(session.text, 'newer typing');
  assert.equal(session.baseline, 'submitted');
  assert.equal(session.baseVersion, 'v2');
  assert.equal(session.isDirty(), true);
  assert.equal(page.previewText, 'newer typing');
});

test('restored local draft based on an older version never reaches the write API', async () => {
  const { session, page } = subject();
  session.baseVersion = 'old';
  page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'draft' }) };
  page.writes.save = () => assert.fail('must not overwrite a newer server version');
  await page.save();
  assert.match(session.reviewMessage, /没有编辑前的记录/);
  assert.equal(session.text, 'draft');
  assert.equal(session.isDirty(), true);
});

test('discarding a restored draft lets new edits save against the loaded version', async () => {
  const { session, page } = subject();
  session.text = 'old draft';
  session.baseVersion = 'old';
  page.editor = { replace: async () => {}, command: async () => ({ documentKey: session.selectedDate, text: 'new text' }) };
  await page.discardDraft();
  assert.equal(session.baseVersion, 'v1');
  assert.equal(session.isDirty(), false);
  const versions = [];
  page.writes.save = async request => { versions.push(request.baseVersion); return { day: day('v2', 'new text') }; };
  await page.save();
  assert.deepEqual(versions, ['v1']);
  assert.equal(session.baseVersion, 'v2');
});

test('a discard finishing after navigation cannot clear the new draft', async () => {
  const { session, page } = subject();
  session.text = 'old draft';
  page.editor = { replace: async () => {
    session.commitDocument(day('v2', 'next', '2026-02-06'), 'next');
    session.text = 'new draft';
  } };
  await page.discardDraft();
  assert.equal(session.text, 'new draft');
  assert.equal(session.isDirty(), true);
});

test('discarding a rejected duplicate-heading draft clears the stale save error', async () => {
  const { session, page } = subject();
  session.text = '### 1. 并发控制\n### 2. 并发控制';
  page.saveError = '同一天不能保存两个“并发控制”小节，请修改重复标题后重试';
  const replacements = [];
  page.editor = { replace: async (body, reset) => replacements.push([body, reset]) };
  await page.discardDraft();
  assert.deepEqual(replacements, [['baseline', true]]);
  assert.equal(session.text, 'baseline');
  assert.equal(session.isDirty(), false);
  assert.equal(page.saveError, '');
});

test('a save reply for a document left behind cannot overwrite the current session', async () => {
  const { session, page } = subject();
  let release;
  page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
  page.writes.save = () => new Promise(resolve => { release = resolve; });
  const saving = page.save();
  await new Promise(resolve => setImmediate(resolve));
  page.dayRevision++;
  session.commitDocument(day('other', 'other document', '2026-02-06'), 'other document');
  release({ day: day('v2', 'submitted') });
  await saving;
  assert.equal(session.selectedDate, '2026-02-06');
  assert.equal(session.text, 'other document');
  assert.equal(session.baseVersion, 'other');
});

test('same-date backup recovery explicitly replaces the mounted editor before installing the session', async () => {
  const { session, page } = subject();
  session.text = 'dirty';
  const replacements = [];
  page.editor = { ready: true, documentKey: session.selectedDate,
    replace: async (body, reset) => replacements.push([body, reset]) };
  await page.applyRestoredDay(day('v2', 'restored'));
  assert.deepEqual(replacements, [['restored', true]]);
  assert.equal(session.text, 'restored');
  assert.equal(session.editorInitialText, 'restored');
  assert.equal(session.baseline, 'restored');
  assert.equal(session.baseVersion, 'v2');
  assert.equal(session.isDirty(), false);
});

test('late editor replacement from a backup cannot install over a newly selected day', async () => {
  const { session, page } = subject();
  let release;
  page.editor = { ready: true, documentKey: session.selectedDate,
    replace: () => new Promise(resolve => { release = resolve; }) };
  const restoring = page.applyRestoredDay(day('v2', 'restored'));
  session.commitDocument(day('other', 'other document', '2026-02-06'), 'other document');
  release();
  await restoring;
  assert.equal(session.text, 'other document');
  assert.equal(session.baseVersion, 'other');
});

test('document loading preserves the local draft version separately from the server baseline', async () => {
  const { session, page } = subject();
  page.pendingEditorRecovery = { namespace: 'synthetic', date: session.selectedDate, text: 'local draft', baseVersion: 'v1' };
  page.reads.day = async () => ({ day: day('v2', 'server changed') });
  await page.loadDay(session.selectedDate);
  assert.equal(session.day.version, 'v2');
  assert.equal(session.baseline, 'server changed');
  assert.equal(session.baseVersion, 'v1');
  assert.equal(session.text, 'local draft');
  assert.equal(session.editorInitialText, 'local draft');
  assert.equal(session.isDirty(), true);
  assert.match(session.reviewMessage, /没有编辑前的记录/);
  assert.equal(page.pendingEditorRecovery, undefined);
});

test('late day loading cannot replace the latest requested document', async () => {
  const { session, page } = subject();
  let release;
  page.reads.day = date => date === '2026-02-05' ? new Promise(resolve => { release = resolve; }) :
    Promise.resolve({ day: day('v3', 'new date', date) });
  const older = page.loadDay('2026-02-05');
  await new Promise(resolve => setImmediate(resolve));
  await page.loadDay('2026-02-06');
  release({ day: day('v2', 'late result') });
  await older;
  assert.equal(session.selectedDate, '2026-02-06');
  assert.equal(session.text, 'new date');
  assert.equal(session.isDirty(), false);
});

test('lost save replies are reconciled only for the exact submitted content', async () => {
  for (const matches of [true, false]) {
    const { session, page } = subject();
    page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
    page.writes.save = async () => { throw new Error('lost reply'); };
    page.reads.day = async () => ({ day: day('v2', matches ? 'submitted' : 'another client') });
    await page.save();
    assert.equal(session.baseline, matches ? 'submitted' : 'baseline');
    assert.equal(session.baseVersion, matches ? 'v2' : 'v1');
    assert.equal(session.text, 'submitted');
    assert.equal(session.isDirty(), !matches);
    if (!matches) assert.match(session.reviewMessage, /已在别处修改/);
  }
});

test('repeated save while the first snapshot is pending sends only one write', async () => {
  const { session, page } = subject();
  let release;
  let writes = 0;
  page.editor = { command: () => new Promise(resolve => { release = resolve; }) };
  page.writes.save = async () => { writes++; return { day: day('v2', 'submitted') }; };
  const saving = page.save();
  await page.save();
  assert.equal(page.documents.saving, true);
  release({ documentKey: session.selectedDate, text: 'submitted' });
  await saving;
  assert.equal(writes, 1);
  assert.equal(page.documents.saving, false);
});

test('disposing the document owner rejects a late write acknowledgement', async () => {
  const { session, page } = subject();
  let release;
  let saved = 0;
  page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
  page.writes.save = () => new Promise(resolve => { release = resolve; });
  page.acceptSavedDay = () => saved++;
  const saving = page.save();
  await new Promise(resolve => setImmediate(resolve));
  page.documents.dispose();
  release({ day: day('v2', 'submitted') });
  await saving;
  assert.equal(saved, 0);
  assert.equal(session.baseVersion, 'v1');
  assert.equal(page.documents.saving, false);
});

test('failed reading retains the current document and retries the original requested date', async () => {
  const { session, page } = subject();
  let fail = true;
  const requests = [];
  page.reads.day = async date => {
    requests.push(date);
    if (fail) throw new Error('synthetic read failure');
    return { day: day('v2', 'recovered', date) };
  };
  await page.loadDay('2026-02-06', 'target', 2);
  assert.equal(session.selectedDate, '2026-02-05');
  assert.equal(session.text, 'baseline');
  assert.equal(page.readFailed, true);
  assert.equal(page.documents.dayRequestLoading, false);
  fail = false;
  await page.retryRead();
  assert.deepEqual(requests, ['2026-02-06', '2026-02-06']);
  assert.equal(session.text, 'recovered');
  assert.equal(page.targetHeading, 'target');
  assert.equal(page.targetHeadingIndex, 2);
  assert.equal(page.readFailed, false);
});

test('disposing the document owner rejects a late read installation', async () => {
  const { session, page } = subject();
  let release;
  page.reads.day = () => new Promise(resolve => { release = resolve; });
  const reading = page.loadDay('2026-02-06');
  await new Promise(resolve => setImmediate(resolve));
  page.documents.dispose();
  release({ day: day('v2', 'late result', '2026-02-06') });
  await reading;
  assert.equal(session.selectedDate, '2026-02-05');
  assert.equal(session.text, 'baseline');
  assert.equal(page.documents.dayRequestLoading, false);
});

test('switching days in the editor reopens a kept draft without changing the preview default', async () => {
  for (const mode of ['preview', 'source', 'split']) {
    const { page, session, editorDrafts } = subject();
    page.sourceMode = mode === 'source';
    page.splitMode = mode === 'split';
    const next = day('next', 'server', '2026-02-06');
    editorDrafts.find = (scope, kind, target) => {
      assert.equal(scope, 'synthetic');
      assert.equal(kind, 'log');
      assert.equal(target, next.date);
      return { scope, target, body: 'kept', baseVersion: 'next' };
    };
    page.installDay(next, next.date, '', -1);
    assert.equal(session.text, mode === 'preview' ? 'server' : 'kept');
    assert.equal(session.isDirty(), mode !== 'preview');
    assert.equal(session.baseline, 'server');
  }
});

test('a conflict on another day retries once with the reloaded file version', async () => {
  for (const changed of [false, true]) {
    const { page, session, ApiError } = subject();
    session.day.fileName = 'month.md';
    page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
    const versions = [];
    page.writes.save = async request => {
      versions.push(request.baseVersion);
      if (versions.length === 1) throw new ApiError('conflict', 409);
      return { day: day('v3', 'submitted') };
    };
    page.reads.day = async () => ({ day: { ...day('v2', changed ? 'external' : 'baseline'), fileName: 'month.md' } });
    await page.save();
    assert.deepEqual(versions, changed ? ['v1'] : ['v1', 'v2']);
    assert.equal(session.isDirty(), changed);
    assert.equal(session.text, 'submitted');
    assert.equal(session.baseVersion, changed ? 'v1' : 'v3');
  }
});

test('an acknowledgement leaves an unflushed editor update dirty', async () => {
  const { page, session } = subject();
  page.editor = { command: async () => ({ documentKey: session.selectedDate, text: 'submitted' }) };
  page.writes.save = async () => {
    session.editorPending = true;
    return { day: day('v2', 'submitted') };
  };
  await page.save();
  assert.equal(session.baseVersion, 'v2');
  assert.ok(session.isDirty());
});

test('a refresh that fails or races with typing cannot replace the mounted draft', async () => {
  for (const failed of [true, false]) {
    const { page, session } = subject();
    session.text = 'draft';
    page.reads.day = async () => {
      if (failed) throw new Error('offline');
      session.text = 'typed while loading';
      return { day: day('v2', 'external') };
    };
    await page.loadDay(session.selectedDate);
    assert.equal(session.text, failed ? 'draft' : 'typed while loading');
    assert.equal(session.baseVersion, 'v1');
    assert.ok(session.isDirty());
  }
});
