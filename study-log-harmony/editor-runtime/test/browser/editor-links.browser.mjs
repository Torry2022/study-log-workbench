import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserScope } from '../../../test/browser/browser-scope.mjs';

test('offline editor validates the exact link selection and isolates it from typing in undo history', async () => {
  const browser = await createBrowserScope(process.env.BROWSER_ENGINE || 'chromium');
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 640 } });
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
    const capture = async () => {
      const { from, to, bookmark, revision } = await request('capture');
      await request('blur');
      return { from, to, bookmark, expectedRevision: revision, text: '[[2026-02-08#术语|示例]]' };
    };
    await request('load', { date: '2026-02-09', text: '已有草稿' });
    await request('focus');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText('示例');
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('Shift+ArrowLeft');
    const selected = await capture();
    assert.deepEqual([selected.from, selected.to], [4, 6]);
    assert.equal((await request('insertLink', selected)).text, '已有草稿' + selected.text);
    assert.equal((await request('undo')).text, '已有草稿示例');
    assert.equal((await request('redo')).text, '已有草稿' + selected.text);
    assert.equal((await request('undo')).text, '已有草稿示例');
    await request('focus');
    await page.keyboard.press('Control+Home');
    const cursor = await capture();
    assert.equal((await request('insertLink', cursor)).text, cursor.text + '已有草稿示例');
    assert.equal((await request('undo')).text, '已有草稿示例');

    const moved = await capture();
    await request('focus');
    await page.keyboard.press('Control+End');
    assert.match((await request('insertLink', moved)).error, /重新选取/);
    await request('release', moved);
    const changed = await capture();
    await request('focus');
    await page.keyboard.press('Control+Home');
    await page.keyboard.insertText('先写');
    await page.keyboard.press('Control+End');
    assert.match((await request('insertLink', changed)).error, /重新选取/);
    assert.equal((await request('snapshot')).text, '先写已有草稿示例');
    const cancelled = await capture();
    await request('release', cancelled);
    assert.match((await request('insertLink', cancelled)).error, /重新选取/);
    const obsolete = await capture();
    await request('load', { date: '2026-02-09', text: '另一版' });
    assert.match((await request('insertLink', obsolete)).error, /重新选取/);
    assert.equal((await request('snapshot')).text, '另一版');
  } finally {
    await browser.close();
  }
});
