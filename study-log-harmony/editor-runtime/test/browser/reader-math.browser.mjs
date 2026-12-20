import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, expect } from '@playwright/test';

for (const engine of [chromium, webkit]) {
  test(engine.name() + ' keeps TeX rows intact and renders charts offline', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 360, height: 720 } });
      const external = [];
      await page.route(/^https?:\/\//, route => {
        external.push(route.request().resourceType());
        return route.abort();
      });
      await page.goto(new URL('../../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
      const markdown = [
        '行内公式 $x_1 < x_2$ 与 **说明**。',
        '$$\n\\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}\n$$',
        '~~~tex\n$x_1$\n~~~',
        '~~~mermaid\nflowchart LR\nA[记录] --> B[回顾]\n~~~',
      ].join('\n\n');
      await page.evaluate(text => window.renderMarkdown(text, '', 'light', 'log', ''), markdown);
      await expect(page.locator('.katex')).toHaveCount(2);
      assert.deepEqual(await page.locator('math mtr').evaluateAll(rows =>
        rows.map(row => Array.from(row.querySelectorAll('mtd'), cell => cell.textContent))
      ), [['1', '0'], ['0', '1']]);
      await expect(page.locator('strong')).toHaveText('说明');
      await expect(page.locator('pre code')).toHaveText('$x_1$');
      await expect(page.locator('.mermaid-host svg').first()).toBeVisible();
      assert.deepEqual(external, []);
    } finally {
      await browser.close();
    }
  });
}
