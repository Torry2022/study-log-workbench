import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserScope } from '../../../test/browser/browser-scope.mjs';

test('draft updates deliver first input, protect preedit, and publish committed input before hiding', async () => {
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
    await request('load', { date: '2026-02-09', text: '' });
    await request('focus');
    const changes = () => page.evaluate(() => window.events.filter(event => event.type === 'change').map(event => event.text));
    await page.keyboard.insertText('甲');
    assert.equal((await changes()).at(-1), '甲');
    await page.locator('.cm-content').dispatchEvent('compositionstart');
    await page.keyboard.insertText('拼');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    let settled = false;
    const snapshot = request('snapshot').then(result => { settled = true; return result; });
    await page.waitForTimeout(130);
    const during = (await changes()).at(-1);
    const snapshotDuringPreedit = settled;
    await page.locator('.cm-content').dispatchEvent('compositionend');
    const result = await snapshot;
    assert.equal(during, '甲');
    assert.equal(snapshotDuringPreedit, false);
    assert.equal(result.text, '甲拼');
    await page.keyboard.insertText('乙');
    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    assert.equal((await changes()).at(-1), '甲拼乙');
  } finally {
    await browser.close();
  }
});
