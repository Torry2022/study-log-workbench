import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
const root = new URL('../entry/src/main/ets/features/notes/', import.meta.url);
const source = (await Promise.all(['NoteEditorSession', 'NotesController'].map(async file =>
  (await readFile(new URL(file + '.ets', root), 'utf8')).replace(/^import .*;\r?\n/gm, '').replace('@Observed', '')
))).join('\n');
class ApiError extends Error {
  constructor(message, statusCode) { super(message); this.statusCode = statusCode; }
}
function load(text, globals = {}) {
  const module = { exports: {} };
  const code = ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  runInNewContext(code, { module, exports: module.exports, ApiError, util: { generateRandomUUID: () => 'note-id' }, ...globals });
  return module.exports;
}
const { NoteEditorSession, NotesController } = load(source);
function subject() {
  const editor = new NoteEditorSession();
  editor.startNew('2026-02-05T10:15:00+08:00');
  editor.body = '初稿';
  editor.sourcesText = '文档一\n文档二';
  const notices = [];
  const transport = { get: async () => ({ notes: [], tags: [], years: [] }) };
  const controller = new NotesController(transport, editor, {
    blocked: () => false, uploading: () => false, navigationChanged() {}, loaded() {},
    success: (label) => notices.push(label), failure() {}
  });
  return { controller, editor, notices, transport };
}

test('a new note is not acknowledged with another id, an empty version or partial contents', async () => {
  for (const mismatch of [{ id: 'other' }, { version: '' }, { body: '另一条记录' }, { sources: ['文档一'] }]) {
    const { controller, editor, notices, transport } = subject();
    transport.post = async (_, request) => {
      const input = request.notes[0];
      const note = { ...input, id: input.clientId, version: 'v1', ...mismatch };
      return { notes: [note] };
    };
    await controller.save();
    assert.equal(editor.editingId, '');
    assert.ok(editor.editing);
    assert.equal(editor.body, '初稿');
    assert.deepEqual(notices, []);
  }
});

test('a committed new note with a lost response adopts its version and keeps subsequent edits', async () => {
  const { controller, editor, transport } = subject();
  transport.post = async (_, request) => {
    const input = request.notes[0];
    const note = { ...input, id: input.clientId, version: 'v1' };
    transport.get = async () => ({ notes: [note], tags: [], years: [] });
    editor.body = '新输入的文字';
    throw new ApiError('connection lost', 0);
  };
  await controller.save();
  assert.equal(editor.editingId, 'note-id');
  assert.equal(editor.baseVersion, 'v1');
  assert.ok(editor.editing);
  assert.notEqual(editor.baseline, editor.value());
  assert.equal(editor.body, '新输入的文字');
});

test('the tag field keeps the entire query when adding it would exceed the limit', async () => {
  const fields = await readFile(new URL('components/NoteEditorFields.ets', root), 'utf8');
  const methods = fields.slice(fields.indexOf('  private tags()'), fields.indexOf('  private tagChoices()'));
  const notices = [];
  const { Field } = load('export class Field { ' + methods + ' }', { appFeedback: { show: text => notices.push(text) } });
  const field = new Field();
  field.change = (_, value) => { field.tagsText = value; };
  field.tagsText = Array.from({ length: 19 }, (_, i) => '标签' + i).join('，');
  field.tagQuery = '新标签，另一项';
  field.addTag(field.tagQuery);
  assert.equal(field.tags().length, 19);
  assert.equal(field.tagQuery, '新标签，另一项');
  assert.match(notices[0], /20/);
  field.addTag('标签1，标签2，最后一个');
  assert.equal(field.tags().length, 20);
  assert.equal(field.tagQuery, '');
  field.tagQuery = '超限';
  field.addTag(field.tagQuery);
  assert.equal(field.tags().length, 20);
  assert.equal(field.tagQuery, '超限');
});
