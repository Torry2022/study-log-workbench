import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';

const source = await readFile(new URL('../entry/src/main/ets/app/ReadingTrail.ets', import.meta.url), 'utf8');
const { ReadingTrail } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(source)));

test('search, cross-month and same-day hops unwind one at a time and permit a different branch', () => {
  const trail = new ReadingTrail();
  let restored = 0;
  const a = '2026-02-01', b = '2026-04-21', c = '2026-08-12';
  trail.fromSearch(a, () => restored++);
  assert.equal(trail.label(), '');
  trail.opened(a);
  assert.equal(trail.label(), '返回搜索结果');
  trail.fromLog(b, a, 'fifth', true);
  trail.opened(b);
  trail.fromLog(b, b, 'paragraph', false);
  trail.opened(b);
  assert.equal(trail.label(), '返回');
  assert.equal(trail.top().position, 'paragraph');
  trail.returnTo(trail.top());
  trail.opened(b);
  assert.equal(trail.top().position, 'fifth');
  assert.equal(trail.top().split, true);
  trail.returnTo(trail.top());
  trail.failed(a);
  assert.equal(trail.top().position, 'fifth');
  trail.returnTo(trail.top());
  trail.opened(a);
  trail.fromLog(c, a, 'alternate', false);
  trail.opened(c);
  assert.equal(trail.top().position, 'alternate');
  trail.returnTo(trail.top());
  trail.opened(a);
  trail.top().restoreSearch();
  assert.equal(restored, 1);
});

test('failed or superseded opens do not add a step, workspace reset forgets pending and committed steps', () => {
  const trail = new ReadingTrail();
  let restored = 0;
  trail.fromSearch('A', () => restored++);
  trail.failed('A');
  assert.equal(restored, 1);
  assert.equal(trail.label(), '');
  trail.fromTab('B', 3, '返回问答');
  trail.opened('B');
  trail.fromLog('C', 'B', 'first', false);
  trail.fromLog('D', 'B', 'second', false);
  trail.opened('C');
  assert.equal(trail.label(), '返回问答');
  trail.failed('D');
  assert.equal(trail.top().tab, 3);
  trail.fromLog('C', 'B', 'third', false);
  trail.clear();
  trail.opened('C');
  assert.equal(trail.label(), '');
});

test('link selection checks H3 titles, disambiguates excerpts and ignores lower headings and code', async () => {
  const targets = await readFile(new URL('../entry/src/main/ets/features/logs/LogLinkTarget.ets', import.meta.url), 'utf8');
  const { linkChoices, chooseLink } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(targets)));
  const content = '## 2026-01-02\n### 1. 样例\n第一段\n#### 子节\n~~~\n### 样例\n~~~\n### 2. 样例\n第二段';
  assert.deepEqual(linkChoices(content, '样例').map(item => item.index), [0, 1]);
  assert.equal(linkChoices(content, '2-样例')[0].index, 1);
  assert.equal(linkChoices(content, '1. 样例')[0].index, 0);
  assert.equal(linkChoices(content, '子节').length, 0);
  let dialog;
  globalThis.ActionSheet = globalThis.AlertDialog = { show: options => { dialog = options; } };
  try {
    const pending = chooseLink(content, '样例');
    assert.match(dialog.sheets[1].title, /第二段/);
    dialog.sheets[1].action();
    assert.equal((await pending).index, 1);
    const stay = chooseLink(content, '目标已改名');
    dialog.primaryButton.action();
    assert.equal(await stay, undefined);
    const day = chooseLink(content, '目标已改名');
    dialog.secondaryButton.action();
    assert.equal((await day).title, '');
  } finally {
    delete globalThis.ActionSheet;
    delete globalThis.AlertDialog;
  }
});

test('search restores a copied result by section, keeps the loaded range and rejects stale fetches', async () => {
  const file = await readFile(new URL('../entry/src/main/ets/app/WorkspaceSearchController.ets', import.meta.url), 'utf8');
  const methods = ['snapshot', 'dismissSearchResults'].map(name => {
    const start = file.indexOf('  ' + name + '(');
    return file.slice(start, file.indexOf('\n  }', start) + 4);
  });
  const code = stripTypeScriptTypes('export class Search {' + methods.join('\n') + '}');
  const { Search } = await import('data:text/javascript,' + encodeURIComponent(code));
  const results = [0, 1, 2].map(sectionIndex => ({ date: '2026-01-03', sectionIndex, hitLine: 2 + sectionIndex }));
  const search = Object.assign(new Search(), {
    searchResults: results, searchQuery: 'Aa', searchHeadingsOnly: true, searchIgnoreCase: false,
    searchRequestRevision: 9, resultOffset: 93
  });
  const restore = search.snapshot({ ...results[1] });
  search.dismissSearchResults();
  search.searchQuery = 'unrelated';
  search.searchHeadingsOnly = false;
  search.searchIgnoreCase = true;
  restore();
  assert.equal(search.searchActiveIndex, 1);
  assert.equal(search.searchResults.length, 3);
  assert.equal(search.searchQuery, 'Aa');
  assert.equal(search.searchHeadingsOnly, true);
  assert.equal(search.searchIgnoreCase, false);
  assert.equal(search.resultOffset, 93);
  assert.equal(search.searchSubmitted, true);
  assert.ok(search.searchRequestRevision > 9);
});

test('opening sources pauses streaming scroll without changing the draft or selected answer', async () => {
  const ui = await readFile(new URL('../entry/src/main/ets/features/qa/QaPage.ets', import.meta.url), 'utf8');
  const start = ui.indexOf('  private pauseAnswerFollow(');
  const pause = ui.slice(start, ui.indexOf('\n  }', start) + 4);
  const open = ui.slice(ui.indexOf('  private openAnswerSource('), ui.indexOf('  private async answerAction('));
  const code = stripTypeScriptTypes('export class Qa {' + pause + open + '}');
  const { Qa } = await import('data:text/javascript,' + encodeURIComponent(code));
  const data = Object.freeze({ question: 'follow up', sending: true, sessionId: 'S', answerViews: new Map([['S:q', 'old']]) });
  const qa = Object.assign(new Qa(), { data, followAnswer: true, returningToBottom: true, readerScrollOffset: 430 });
  let route;
  qa.onCitation = (...args) => route = args;
  const message = { citations: [{ sourceId: 'S1', date: '2026-01-02', heading: '标题', headingIndex: 2, excerpt: '正确的原句' }] };
  qa.openAnswerSource(message, 'S1:-2:0');
  assert.deepEqual(route, ['2026-01-02', '标题', 2, JSON.stringify(['正确的原句', null])]);
  qa.openAnswerSource(message, 'S1:3:2');
  assert.deepEqual(route, ['2026-01-02', '标题', 2, JSON.stringify(['正确的原句', '原句'])]);
  assert.equal(qa.followAnswer, false);
  assert.equal(qa.returningToBottom, false);
  assert.equal(qa.readerScrollOffset, 430);
  assert.equal(qa.data.answerViews.get('S:q'), 'old');
  assert.equal(qa.data.question, 'follow up');
});

test('following up on an older answer requires confirming the same version and draft', async () => {
  const ui = await readFile(new URL('../entry/src/main/ets/features/qa/QaPage.ets', import.meta.url), 'utf8');
  const send = ui.slice(ui.indexOf('  private sendQuestion('), ui.indexOf('  private openAnswerSource('));
  const code = stripTypeScriptTypes('export class Qa {' + send.replace('AlertDialog.show', 'this.confirm') + '}');
  const { Qa } = await import('data:text/javascript,' + encodeURIComponent(code));
  let dialog, sent = 0, version = 'old';
  const data = { question: 'follow up', sessionId: 'A', answerMessages: () => [{ id: version }],
    viewingPreviousAnswer: () => version === 'old', send: () => sent++ };
  const qa = Object.assign(new Qa(), { data, confirm: options => dialog = options });
  qa.sendQuestion();
  dialog.primaryButton.action();
  assert.equal(sent, 0);
  assert.equal(data.question, 'follow up');
  qa.sendQuestion();
  version = 'new';
  dialog.secondaryButton.action();
  assert.equal(sent, 0);
  version = 'old';
  qa.sendQuestion();
  dialog.secondaryButton.action();
  assert.equal(sent, 1);
  version = 'new';
  qa.sendQuestion();
  assert.equal(sent, 2);
});
