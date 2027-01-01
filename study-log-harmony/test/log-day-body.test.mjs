import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

async function loadBody() {
  const source = await readFile(new URL('../entry/src/main/ets/features/logs/LogDayBody.ets', import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
  } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports });
  return module.exports;
}

test('a lost day-write response is accepted only for the exact saved body', async () => {
  const { editableDayBody, matchesSubmittedDay } = await loadBody();
  const body = '### 1. 并发控制\n\n跨月合成资料。\nsynthetic-log-loss-20260929';
  const day = { date: '2026-02-05', exists: true, version: 'v2',
    content: `## 2026-02-05\n\n${body}\n\n---\n` };
  assert.equal(editableDayBody(day), body);
  assert.equal(matchesSubmittedDay(day, body), true);
  assert.equal(matchesSubmittedDay(day, `${body}\n另一个客户端的文字`), false);
  assert.equal(matchesSubmittedDay({ ...day, exists: false }, body), false);
  assert.equal(matchesSubmittedDay({ ...day, version: null }, body), false);
  assert.equal(matchesSubmittedDay(day, `${body}\n`), false);
});

test('legacy headings are structural only on the first line for this date', async () => {
  const { editableDayBody } = await loadBody();
  const date = '2026-02-05';
  const body = '    ## 2026-2-5\n    ---\n\n> ## 2026-02-05\n\n~~~md\n## 2026-2-5\n~~~\n\n    ---';
  for (const heading of ['## 2026-2-5', '  ##\t2026-02-5  ###', '## 2026-2-05', '## 2026-02-05']) {
    assert.equal(editableDayBody({ date, content: (heading + '\n \n' + body).replaceAll('\n', '\r\n') }), body);
    assert.equal(editableDayBody({ date, content: heading }), '');
  }
  for (const text of ['## 2026-02-06', '## 2026-02-05 计划', '## 2026-02-050', body]) {
    assert.equal(editableDayBody({ date, content: text }), text);
  }
});

test('a lost delete response is accepted only when the selected day is absent', async () => {
  const { matchesDeletedDay } = await loadBody();
  const day = { date: '2026-02-05', exists: false, version: null, content: '' };
  assert.equal(matchesDeletedDay(day, '2026-02-05'), true);
  assert.equal(matchesDeletedDay({ ...day, exists: true }, '2026-02-05'), false);
  assert.equal(matchesDeletedDay({ ...day, date: '2026-02-06' }, '2026-02-05'), false);
});

test('a restored backup is confirmed only for the selected day and historical body', async () => {
  const { matchesRestoredContent } = await loadBody();
  const day = { date: '2026-02-05', exists: true, version: 'v3',
    content: '## 2026-02-05\n\n### 1. 并发控制\n\n原有资料。' };
  const historical = '## 2026-02-05\n\n### 1. 并发控制\n\n原有资料。\n\n---\n';
  assert.equal(matchesRestoredContent(day, '2026-02-05', historical), true);
  assert.equal(matchesRestoredContent(day, '2026-02-06', historical), false);
  assert.equal(matchesRestoredContent({ ...day, exists: false }, '2026-02-05', historical), false);
  assert.equal(matchesRestoredContent({ ...day, content: `${day.content}\n他人修改` }, '2026-02-05', historical), false);
  assert.equal(matchesRestoredContent({ ...day, content: day.content.replace('原有资料。', '  原有资料。') },
    '2026-02-05', historical), false);
});

test('CRLF source body has the same baseline as the editor snapshot without hiding real edits', async () => {
  const { editableDayBody, matchesSubmittedDay } = await loadBody();
  const body = '### 合成标题\n\n第一段。\n\n```text\n---\n第二行\n```';
  const day = { date: '2026-02-05', exists: true, version: 'v1', content: (`## 2026-02-05\n\n${body}\n\n---\n`).replaceAll('\n', '\r\n') };
  const original = day.content;
  assert.equal(editableDayBody(day), body);
  assert.equal(matchesSubmittedDay(day, body), true);
  assert.equal(matchesSubmittedDay(day, body.replace('第一段', '已修改')), false);
  assert.equal(day.content, original, 'reading for the editor must not rewrite the source document');
});
