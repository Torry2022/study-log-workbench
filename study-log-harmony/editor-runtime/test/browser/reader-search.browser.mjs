import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, expect } from '@playwright/test';

for (const engine of [chromium, webkit]) {
  test(engine.name() + ' locates one visible match with the submitted filters', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
      await page.route(/^https?:\/\//, route => route.abort());
      await page.goto(new URL('../../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
      await page.evaluate(async () => {
        const text = '前文提到取样间隔和 sampleID。\n\n> ### 引用里的取样间隔\n\n' +
          '示例段落。\n\n'.repeat(36) + '### **取样间隔**与滤波\n\nSampleID\n\n' + '后续说明。\n\n'.repeat(24);
        await window.renderMarkdown(text, '', 'light', 'log', '');
      });
      const hit = page.locator('mark.search-hit-highlight');
      await page.evaluate(() => window.scrollToText('SampleID', false, false));
      await expect(hit).toHaveText('SampleID');
      await page.evaluate(() => window.scrollToText('SampleID', true, false));
      await expect(hit).toHaveText('sampleID');
      await page.evaluate(() => window.scrollToText('取样间隔', false, true));
      await expect(hit).toHaveCount(1);
      assert.ok(await hit.evaluate(el => el.closest('h3') && !el.closest('blockquote')));
      await expect(hit).toBeInViewport();

      await page.evaluate(async () => {
        const text = '~~~js\nconst value = "' + 'x'.repeat(160) + 'EndMarker";\n~~~\n';
        await window.renderMarkdown(text, '', 'light', 'log', '');
        window.scrollToText('EndMarker', false, false);
        await document.fonts.ready;
      });
      await expect(hit).toHaveText('EndMarker');
      await expect(hit).toBeInViewport({ ratio: 1 });
    } finally {
      await browser.close();
    }
  });
}
