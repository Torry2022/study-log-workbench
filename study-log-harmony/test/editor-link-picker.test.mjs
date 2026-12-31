import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const core = new URL('../entry/src/main/ets/', import.meta.url);
const source = await readFile(new URL('common/editor/EditorLinkPicker.ets', core), 'utf8');
const start = source.indexOf('  aboutToAppear()');
const end = source.indexOf('  @Builder', start);
assert.ok(start >= 0 && end > start, 'picker method boundaries missing');
const methods = ts.transpileModule(`class Host { ${source.slice(start, end)} }`, {
  compilerOptions: { target: ts.ScriptTarget.ES2022 }
}).outputText;
const cancellationSource = await readFile(new URL('common/network/ReadCancellation.ets', core), 'utf8');
const cancellationCode = ts.transpileModule(cancellationSource.replace('export class', 'class'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 }
}).outputText;
const ReadCancellation = new Function(`${cancellationCode}; return ReadCancellation;`)();
const linksSource = await readFile(new URL('common/editor/EditorLinks.ets', core), 'utf8');
const linksCode = ts.transpileModule(linksSource, { compilerOptions: { module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022 } }).outputText;
const linksModule = { exports: {} };
new Function('module', 'exports', `${linksCode}`)(linksModule, linksModule.exports);

const candidate = (number, headingId = `section-${number}`) => ({ kind: 'heading', date: '2026-10-15',
  heading: `合成 ${number}`, headingId, preview: '' });

function setup() {
  const timers = new Map(), pending = [];
  let sequence = 0;
  const api = { get(path, read) { return new Promise((resolve, reject) => pending.push({ path, read, resolve, reject })); } };
  const Host = new Function('apiClient', 'ReadCancellation', 'setTimeout', 'clearTimeout', 'focusControl',
    'editorLinkMarkup', 'editorLinkSearchPath', 'editorLinkVerificationPath', 'KeyType', `${methods}; return Host;`)(api, ReadCancellation,
    callback => { timers.set(++sequence, callback); return sequence; }, id => timers.delete(id),
    { requestFocus() {} }, linksModule.exports.editorLinkMarkup, linksModule.exports.editorLinkSearchPath,
    linksModule.exports.editorLinkVerificationPath, { Down: 0 });
  const host = Object.assign(new Host(), { query: '', alias: '', initialAlias: '', results: [], loading: false,
    loadingMore: false, inserting: false, error: '', moreError: '', hasMore: false, headingsOnly: false,
    caseSensitive: false, date: '', resultsKey: '', nextOffset: 0, revision: 0, lifecycleRevision: 0,
    timer: -1, focusTimer: -1, activeIndex: -1, scroller: { scrollToIndex() {}, scrollTo() {} }, onClose() {}, onInsert: async () => {} });
  return { host, pending, run() {
    const callbacks = [...timers.values()]; timers.clear(); return Promise.all(callbacks.map(callback => callback()));
  } };
}

async function first(harness, rows = Array.from({ length: 40 }, (_, index) => candidate(index)), hasMore = true) {
  harness.host.search(true);
  const work = harness.run();
  harness.pending.at(-1).resolve({ results: rows, hasMore });
  await work;
}

test('actual picker method sends public filters and cancels initial and paging reads when conditions change', async () => {
  const harness = setup();
  harness.host.query = 'Agent 路由'; harness.host.date = '2026-10-16';
  harness.host.headingsOnly = true; harness.host.caseSensitive = true;
  harness.host.search(true);
  const initial = harness.run();
  const old = harness.pending.at(-1);
  assert.equal(old.path, '/links?query=Agent%20%E8%B7%AF%E7%94%B1&limit=40&offset=0&ignoreCase=false&scope=heading&date=2026-10-16&editor=1');
  harness.host.query = '新条件'; harness.host.search(true);
  assert.equal(old.read.cancelled, true);
  const replacement = harness.run();
  old.resolve({ results: [candidate(99)], hasMore: false }); await initial;
  const fresh = harness.pending.at(-1);
  fresh.resolve({ results: Array.from({ length: 40 }, (_, index) => candidate(index)), hasMore: true });
  await replacement;
  const page = harness.host.loadMore(); const pageRead = harness.pending.at(-1);
  harness.host.caseSensitive = false; harness.host.search(true);
  assert.equal(pageRead.read.cancelled, true);
  const latest = harness.run();
  pageRead.resolve({ results: [candidate(40)], hasMore: false }); await page;
  harness.pending.at(-1).resolve({ results: [candidate(8)], hasMore: false }); await latest;
  assert.deepEqual(harness.host.results, [candidate(8)]);
});

test('paging failure waits for explicit retry, keeps the raw offset and preserves distinct heading ids', async () => {
  const harness = setup(); await first(harness);
  const failed = harness.host.loadMore();
  assert.match(harness.pending[1].path, /offset=40/);
  harness.pending[1].reject(new Error('合成分页失败')); await failed;
  assert.equal(harness.host.moreError, '合成分页失败');
  await harness.host.loadMore();
  assert.equal(harness.pending.length, 2, 'onReachEnd must not automatically retry a failed page');
  const retry = harness.host.loadMore(true);
  assert.match(harness.pending[2].path, /offset=40/);
  harness.pending[2].resolve({ results: [candidate(39), candidate(40, 'same-title-a'),
    candidate(40, 'same-title-b')], hasMore: true });
  await retry;
  assert.equal(harness.host.results.length, 42);
  assert.equal(harness.host.nextOffset, 43);
  const next = harness.host.loadMore();
  assert.match(harness.pending[3].path, /offset=43/);
  harness.pending[3].resolve({ results: [], hasMore: true }); await next;
  assert.equal(harness.host.hasMore, false);
});

test('closing cancels owned reads and a closed date picker callback cannot search or change state', async () => {
  const harness = setup(); await first(harness);
  const page = harness.host.loadMore(); const pageRead = harness.pending.at(-1);
  const dialogs = [];
  harness.host.getUIContext = () => ({ showDatePickerDialog: options => dialogs.push(options) });
  harness.host.chooseDate();
  harness.host.aboutToDisappear();
  assert.equal(pageRead.read.cancelled, true);
  const requestCount = harness.pending.length;
  dialogs[0].onDateAccept(new Date(2026, 9, 16));
  assert.equal(harness.host.date, '');
  await harness.run();
  assert.equal(harness.pending.length, requestCount);
  pageRead.resolve({ results: [candidate(41)], hasMore: false }); await page;
  assert.equal(harness.host.results.length, 40);
});

test('picker UI routes automatic and explicit pagination separately without duplicating an empty footer', () => {
  assert.match(source, /onReachEnd\(\(\) => this\.loadMore\(\)\)/);
  assert.match(source, /onClick\(\(\) => this\.loadMore\(true\)\)/);
  assert.match(source, /if \(this\.results\.length > 0 && \(this\.breakpoint !== WorkspaceBreakpoint\.COMPACT \|\| this\.loadingMore \|\| this\.moreError\)\)/);
  assert.match(source, /showDateToggle: true/);
  assert.match(source, /!this\.query\.trim\(\) && !this\.date \? '最近的日志与小节'/);
  assert.match(source, /Column\(\{ space: 8 \}\) \{\s*this\.searchInput\(\)\s*this\.dateFilter\(\)/);
  const searchSection = source.slice(source.indexOf('  build()'), source.indexOf(".id('editor_link_results')"));
  assert.match(searchSection, /if \(this\.breakpoint === WorkspaceBreakpoint\.COMPACT\) \{ this\.resultFooter\(\) \}/);
  assert.match(source, /if \(this\.breakpoint !== WorkspaceBreakpoint\.COMPACT\) \{ this\.resultFooter\(\) \}/);
});

test('selected words stay as display text after a different search, only a checked target can insert', async () => {
  const harness = setup(), { host, pending } = harness;
  const inserted = [];
  host.onInsert = async markup => inserted.push(markup);
  host.initialAlias = '保留选中文本';
  host.aboutToAppear();
  assert.equal(host.query, host.initialAlias);
  host.query = '改查别的词';
  const row = { ...candidate(3), context: '略长的前后文', targetVersion: 'day+rev' };
  await first(harness, [row], false);
  assert.equal(host.alias, host.initialAlias);
  const insert = host.insert(row);
  await host.insert(row);
  assert.equal(pending.length, 2);
  assert.equal(pending.at(-1).path, '/links?date=2026-10-15&verify=day%2Brev');
  assert.deepEqual(inserted, []);
  pending.at(-1).resolve({ valid: true });
  await insert;
  assert.deepEqual(inserted, ['[[2026-10-15#section-3|保留选中文本]]']);
  assert.equal(host.inserting, false);
});

test('ambiguous and unsupported headings require explicit whole-day selection with the same label', async () => {
  const row = { ...candidate(2), targetVersion: 'day-version' };
  for (const fault of ['ambiguous', 'unsupported']) {
    const harness = setup(), { host, pending } = harness;
    host.alias = '自定义文字';
    const item = { ...row, [fault]: true };
    await first(harness, [item]);
    const inserted = [];
    host.onInsert = async markup => inserted.push(markup);
    await host.insert(item);
    assert.match(host.notice, /整篇日志/);
    assert.equal(pending.length, 1);
    const day = host.insert(item, true);
    pending.at(-1).resolve({ valid: true });
    await day;
    assert.deepEqual(inserted, ['[[2026-10-15|自定义文字]]']);
  }
});

test('stale target refreshes results and retains query and alias, failed verification permits a retry', async () => {
  const harness = setup(), { host, pending } = harness;
  host.query = '查询内容';
  host.alias = '显示文字';
  const row = { ...candidate(8), targetVersion: 'old' }, next = { ...row, targetVersion: 'new' };
  await first(harness, [row], false);
  const inserted = [];
  host.onInsert = async markup => inserted.push(markup);
  const old = host.insert(row);
  pending.at(-1).resolve({ valid: false });
  await old;
  assert.match(host.notice, /重新选择/);
  const refresh = harness.run();
  pending.at(-1).resolve({ results: [next] });
  await refresh;
  assert.equal(host.query, '查询内容');
  assert.equal(host.alias, '显示文字');
  assert.deepEqual(host.results, [next]);
  const failed = host.insert(next);
  pending.at(-1).reject(new Error('模拟离线'));
  await failed;
  assert.deepEqual(inserted, []);
  assert.equal(host.notice, '模拟离线');
  const retried = host.insert(next);
  assert.match(pending.at(-1).path, /verify=new$/);
  pending.at(-1).resolve({ valid: true });
  await retried;
  assert.equal(inserted.length, 1);
});

test('dismissal, edits to query or alias and old servers never produce a link from a stale response', async () => {
  for (const action of ['cancel', 'aboutToDisappear', 'search', 'alias', 'legacy']) {
    const harness = setup(), { host, pending } = harness;
    const row = { ...candidate(4), targetVersion: 'before' };
    await first(harness, [row], false);
    const inserted = [];
    host.onInsert = async markup => inserted.push(markup);
    const work = host.insert(row);
    if (action === 'alias') host.alias = '已修改';
    else if (action === 'search') { host.query = '改查'; host.search(); }
    else if (action !== 'legacy') host[action]();
    pending.at(-1).resolve(action === 'legacy' ? { results: [] } : { valid: true });
    await work;
    assert.deepEqual(inserted, []);
    if (action === 'legacy') assert.match(host.notice, /升级/);
  }
  const harness = setup();
  await first(harness);
  await harness.host.insert(candidate(2));
  assert.match(harness.host.notice, /升级/);
  assert.equal(harness.pending.length, 1);
});

test('same title with distinct section numbers survives page boundaries', async () => {
  const harness = setup();
  const row = { ...candidate(8), sectionIndex: 3, ambiguous: true };
  await first(harness, [row]);
  const more = harness.host.loadMore();
  harness.pending.at(-1).resolve({ results: [row, { ...row, sectionIndex: 4 }], hasMore: false });
  await more;
  assert.deepEqual(harness.host.results.map(item => item.sectionIndex), [3, 4]);
});

const fieldsSource = await readFile(new URL('features/notes/components/NoteEditorFields.ets', core), 'utf8');
const fieldsHost = ts.transpileModule(`class Fields {
  ${fieldsSource.slice(fieldsSource.indexOf('  private change('), fieldsSource.indexOf('  private inline('))}
}`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const Fields = new Function('KeyCode', 'workspaceKey', `${fieldsHost}; return Fields;`)(
  { KEYCODE_Z: 'z', KEYCODE_K: 'k' }, (event, key) => event === key);

function note(field) {
  const edits = [], positions = [];
  const host = Object.assign(new Fields(), { activeField: field, from: 1, to: 3, editorRevision: 3,
    baseVersion: 'same-note', body: '甲正文乙', insight: '丙看法丁', markdownTools: true, editable: true,
    onFieldChange: (...args) => edits.push(args), restoreSelection: (...args) => positions.push(args) });
  assert.equal(host.linkShortcut('k'), true);
  return { host, edits, positions };
}

test('an internal link replaces only the captured note selection and undoes as one edit', () => {
  for (const field of ['body', 'insight']) {
    const { host, edits, positions } = note(field);
    const original = host[field], alias = original.slice(1, 3);
    assert.equal(host.linkAlias, alias);
    const markup = linksModule.exports.editorLinkMarkup({ kind: 'day', date: '2026-01-25', heading: null }, alias);
    host.insertLink(markup);
    assert.equal(host[field], original[0] + markup + original[3]);
    assert.equal(host.linkOpen, false);
    assert.equal(host.linkShortcut('z'), true);
    assert.deepEqual(edits, [[field, original[0] + markup + original[3]], [field, original]]);
    assert.deepEqual(positions.at(-1), [field, 1, 3]);
    assert.equal(host.canUndoLink(), false);
    assert.equal(host.body, '甲正文乙');
    assert.equal(host.insight, '丙看法丁');
  }
});

test('closing the note picker, changing field, selection, text, note or version invalidates a pending insertion', () => {
  for (const patch of [{ linkOpen: false }, { activeField: 'insight' }, { from: 0 }, { to: 2 },
    { body: '改了' }, { baseVersion: 'saved' }, { editorRevision: 4 }]) {
    const { host, edits } = note('body');
    Object.assign(host, patch);
    assert.throws(() => host.insertLink('[[2026-01-25]]'), /重新选取/);
    assert.equal(edits.length, 0);
  }
  const { host } = note('insight');
  host.insertLink('[[2026-01-25]]');
  host.change('insight', '手写新草稿');
  assert.equal(host.linkShortcut('z'), false);
  host.undoInsertion();
  assert.equal(host.insight, '手写新草稿');
});

test('the journal controller checks the same open editor and base version before requesting a strict insert', async () => {
  const log = await readFile(new URL('features/logs/LogsReaderPage.ets', core), 'utf8');
  const section = log.slice(log.indexOf('  private async insertLink('), log.indexOf('  private closeLink('));
  const code = ts.transpileModule(`class Journal { ${section} }`, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  const Journal = new Function(`${code}; return Journal;`)();
  const writes = [];
  const target = { documentKey: '2026-10-06' };
  const session = { selectedDate: target.documentKey, day: { date: target.documentKey }, baseVersion: 'a' };
  const logHost = Object.assign(new Journal(), { sourceMode: true, session, linkOpen: true, linkTarget: target,
    linkBaseVersion: 'a', editor: { insert: (...args) => writes.push(args) }, closeLink() { this.linkOpen = false; } });
  session.baseVersion = 'b';
  await assert.rejects(logHost.insertLink('link'), /重新选取/);
  session.baseVersion = 'a';
  session.selectedDate = 'other';
  await assert.rejects(logHost.insertLink('link'), /重新选取/);
  session.selectedDate = target.documentKey;
  await logHost.insertLink('link');
  await assert.rejects(logHost.insertLink('link'), /重新选取/);
  assert.deepEqual(writes, [[target, 'link', true]]);
});
