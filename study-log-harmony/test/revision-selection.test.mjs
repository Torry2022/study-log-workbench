import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ts = createRequire(new URL('../../study-log-web/package.json', import.meta.url))('typescript');
const root = new URL('../entry/src/main/ets/features/logs/', import.meta.url);
const source = name => readFile(new URL(name + '.ets', root), 'utf8');
const compile = (src, globals = {}) => {
  const module = { exports: {} };
  const code = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022 } }).outputText;
  runInNewContext(code, { module, exports: module.exports, Error, ...globals });
  return module.exports;
};
const withoutImports = s => s.replace(/^import .*$/gm, '');
const body = compile(withoutImports(await source('LogDayBody')));
const { RevisionSelection, revisionBody, leaveRevision } = compile(withoutImports(await source('RevisionSelection')), {
  ...body, AlertDialog: { show(p) { prompt = p; } }
});
let prompt;
const date = '2026-01-05';
const day = { date, exists: true, version: '2', content: '## 2026-1-5\r\n\r\n原文\r\n', instanceId: 'space', fileName: 'year' };
function selection(conflict) {
  return new RevisionSelection('选择结果', '本机', date, '原文', '2', 'year', true, 'space', conflict);
}
const session = () => ({ selectedDate: date, day, text: '本机', isDirty: () => true, difference: () => '' });

test('both selection modes bind the preview to the exact workspace, file and text', () => {
  assert.equal(revisionBody(day.content, date), '原文');
  for (const mode of [true, false]) {
    const changed = selection(mode);
    changed.verify(session(), day);
    for (const patch of [{ date: 'other' }, { exists: false }, { instanceId: 'other' }, { version: '3' },
      { fileName: 'other' }, { content: '改动' }]) {
      assert.throws(() => changed.verify(session(), { ...day, ...patch }), /已保存的内容有变化/);
    }
    for (const patch of [{ text: '新输入' }, { editorPending: true }, { submitted: '尚未确认' }]) {
      assert.throws(() => changed.verify({ ...session(), ...patch }, day), /本机草稿/);
    }
  }
  assert.throws(() => selection(false).verify({ ...session(), difference: () => 'changed' }, day), /先返回编辑区/);
});

test('leaving a preview cannot silently drop the manual result', () => {
  let left = 0;
  leaveRevision(true, () => left++);
  prompt.primaryButton.action();
  assert.equal(left, 0);
  prompt.secondaryButton.action();
  assert.equal(left, 1);
});

test('an explicit transfer rechecks the document and switches to the unsaved source editor without writing', async () => {
  const page = await source('LogsReaderPage');
  const method = page.slice(page.indexOf('  private async applyRevision('), page.indexOf('  private async openBackups('));
  const { Host } = compile('export class Host {' + method + '}', { revisionBody, appFeedback: { show() {} } });
  for (const conflict of [true, false]) {
    const original = { ...session(), reviewMessage: conflict ? 'changed' : '', editorDocumentKey: 'key',
      useVersion(latest) { this.origin = latest; this.reviewMessage = ''; } };
    const writes = [];
    const reads = { day: async () => ({ day }), invalidate() {} };
    const host = Object.assign(new Host(), { session: original, logSession: original, reads, logReads: reads,
      backupOpen: !conflict, documents: { saving: false }, checkRevisionAccess() {}, modeLayoutRevision: 0,
      updateRecoveryDraft() {}, reportDraft() {}, onDirtyChange() {}, isDirty: () => true,
      editor: { ready: true, async command() { return { documentKey: date, text: original.text }; },
        async replace(text) { writes.push(text); } } });
    await host.applyRevision(selection(conflict));
    assert.equal(original.day.version, '2');
    assert.equal(original.baseline, '原文');
    assert.equal(original.text, '选择结果');
    assert.equal(host.sourceMode, true);
    assert.equal(host.backupOpen, false);
    assert.deepEqual(writes, ['选择结果']);
  }
});
