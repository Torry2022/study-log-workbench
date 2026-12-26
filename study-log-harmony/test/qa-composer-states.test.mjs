import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
const ts = createRequire(new URL('../../study-log-web/package.json', import.meta.url))('typescript');
const source = (await readFile(new URL('../entry/src/main/ets/features/qa/QaPage.ets', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const start = source.indexOf(".id('qa_send')"), end = source.indexOf('.onClick(', start);
assert.ok(start >= 0 && end > start);
const button = source.slice(start, end);
const input = source.slice(source.indexOf(".id('qa_question_input')"), start);
const expression = (name, next, control = button) => {
  const match = control.match(new RegExp('\\.' + name + '\\(([\\s\\S]*?)\\)\\s*\\.' + next + '\\('));
  assert.ok(match, name); return match[1];
};
const helpers = ['composerText', 'stopButton', 'savingAnswer'].map(name =>
  source.match(new RegExp('  private ' + name + '\\([^\\n]+'))?.[0] || '').join('\n');
const module = { exports: {} };
const code = ts.transpileModule(`export class ButtonState {
  ${helpers}
  ${source.match(/  private canAsk\(\): boolean \{[\s\S]*?\n  \}/)[0]}
  inputEnabled() { return ${expression('enabled', 'onFocus', input)}; }
  change = ${expression('onChange', 'onKeyPreIme', input)};
  enabled() { return ${expression('enabled', 'accessibilityText')}; }
  opacity() { return ${expression('opacity', 'enabled')}; }
  label() { return ${expression('accessibilityText', 'bindTips')}; }
  color() { return ${expression('backgroundColor', 'fontColor')}; }
}`, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
runInNewContext(code, { module, exports: module.exports, $r: value => value });

function state(values = {}) {
  const host = new module.exports.ButtonState();
  Object.assign(host, { configured: true, queueEditId: '', queueEditContent: '',
    data: { question: '', sending: false, receivedDone: false, pendingWrite: undefined,
      sessionLoading: false, taskSaving: false, taskBlocked: false, taskSaveError: '',
      canSendModel: () => true, questionEdit: () => undefined, canQueueQuestion: () => false, queueBusy: false, queue: { items: [] }, ...values } });
  return host;
}

test('the native composer rejects late keyboard input during a session change only', () => {
  const host = state({ switchingSession: true, sessionLoading: true, question: '保留当前问题' });
  assert.equal(host.inputEnabled(), false);
  host.change('迟到的输入', { value: '拼音' });
  assert.equal(host.data.question, '保留当前问题');
  assert.ok(!host.composingQuestion);
  host.data.switchingSession = false;
  assert.equal(host.inputEnabled(), true);
  host.data.sending = true;
  assert.equal(host.inputEnabled(), false);
});

test('native send stop and save states use the same action palette and disabled feedback', () => {
  for (const [values, enabled, label, color, opacity] of [
    [{}, false, '发送问题', 'primary', 0.58],
    [{ question: '合成输入' }, true, '发送问题', 'primary', 1],
    [{ question: '合成输入', taskMode: true, taskReady: false }, false, '发送问题', 'primary', 1],
    [{ question: '合成输入', canSendModel: () => false }, false, '发送问题', 'primary', 1],
    [{ sending: true }, true, '停止生成', 'surface_dark', 1],
    [{ sending: true, receivedDone: true }, false, '正在保存回答', 'surface_dark', 0.58],
    [{ sending: true, pendingWrite: {} }, false, '正在保存回答', 'surface_dark', 0.58],
    [{ question: '合成输入', sessionLoading: true }, false, '发送问题', 'primary', undefined],
    [{ question: '合成输入', taskSaving: true }, false, undefined, undefined, undefined]
  ]) {
    const host = state(values);
    assert.equal(host.enabled(), enabled, JSON.stringify(values));
    if (label) assert.equal(host.label(), label);
    if (color) assert.equal(host.color(), 'app.color.' + color);
    if (opacity !== undefined) assert.equal(host.opacity(), opacity);
  }
  if (source.includes('private stopButton')) {
    const queue = state({ sending: true, question: '排队输入', canQueueQuestion: () => true });
    assert.equal(queue.enabled(), true); assert.equal(queue.label(), '发送问题');
    queue.queueEditId = 'queued'; queue.queueEditContent = '编辑队列'; queue.data.queue.items = [{ id: 'queued' }];
    assert.equal(queue.enabled(), true); assert.equal(queue.label(), '保存修改');
  }
});
