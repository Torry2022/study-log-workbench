import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserScope } from '../../../test/browser/browser-scope.mjs';

test('save diagnostics move the original caret without focusing, editing or consuming a newer selection', async () => {
  const browser = await createBrowserScope(process.env.BROWSER_ENGINE || 'chromium');
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 480 } });
    await page.addInitScript(() => {
      window.events = [];
      window.editorBridge = { message: raw => window.events.push(JSON.parse(raw)) };
    });
    await page.goto(new URL('../../../entry/src/main/resources/rawfile/editor/index.html', import.meta.url).href);
    let sequence = 0;
    const request = (action, other = {}) => page.evaluate(async payload => {
      await window.editorRequest(payload);
      return window.events.find(item => item.type === 'result' && item.requestId === payload.requestId);
    }, { documentKey: 'journal:1', requestId: ++sequence, action, ...other });
    const address = ({ from, to, revision }) => ({ from, to, expectedRevision: revision, line: 61 });
    const prefix = '正文\n'.repeat(60);
    const text = prefix + '~~~md\n## 2026-02-10';
    await request('load', { date: '2026-02-09', text });
    const original = address(await request('snapshot'));
    const located = await request('locateError', original);
    assert.equal(located.text, text);
    assert.equal(located.revision, original.expectedRevision);
    assert.equal(located.from, prefix.length);
    assert.equal(located.to, prefix.length);
    await page.waitForFunction(() => document.querySelector('.cm-scroller').scrollTop > 0);
    assert.equal(await page.evaluate(() => document.activeElement.matches('.cm-content')), false);
    assert.equal((await request('locateError', { ...original, line: 2 })).from, prefix.length, 'caret moved');
    await request('focus');
    await page.keyboard.insertText('补写');
    const changed = await request('snapshot');
    assert.equal((await request('locateError', { ...address(changed), expectedRevision: original.expectedRevision, line: 2 })).from,
      changed.from, 'newer typing');
    assert.equal((await request('locateError', { ...address(changed), line: 200 })).from, changed.from);
    await page.locator('.cm-content').dispatchEvent('compositionstart');
    assert.equal((await request('locateError', { ...address(changed), line: 2 })).from, changed.from, 'IME active');
    await page.locator('.cm-content').dispatchEvent('compositionend');
    await request('load', { documentKey: 'journal:2', date: '2026-02-10', text: '另一日' });
    assert.match((await request('locateError', original)).error, /文档已变化/);
    assert.equal((await request('snapshot', { documentKey: 'journal:2' })).text, '另一日');
  } finally {
    await browser.close();
  }
});
