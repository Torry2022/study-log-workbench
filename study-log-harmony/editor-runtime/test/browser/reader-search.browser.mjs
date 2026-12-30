import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, expect } from '@playwright/test';

for (const engine of [chromium, webkit]) {
  test(engine.name() + ' opens the selected log section and cycles through literal matching lines', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 360, height: 640 } });
      await page.route(/^https?:\/\//, route => route.abort());
      await page.goto(new URL('../../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
      await page.evaluate(async () => {
        window.day = [
          '说明里提到 SSE。', '', '### 1. SSE 入门', '', '### 2. 取样', '',
          '![图](./assets/a.png)', '这是第二节的 JSSE 和 SSE。', '',
          '> ### SSE 引文', '', '~~~js', '### SSE 代码', '~~~', '',
          '#### 表格', '', '| 术语 |', '| --- |', '| sse |', '',
          '### 3. SSE 比较', '', '第一个条件。', ''
        ].join('\n') + '后续内容。\n\n'.repeat(30);
        await window.renderMarkdown(window.day, '', 'light', 'log', '');
      });
      const search = (line, section, title, options = {}, headings = false) =>
        page.evaluate(({ target, headings }) => window.scrollToText('SSE', true, headings, target),
          { target: { line, section, title, ...options }, headings });
      const bar = page.locator('#reader-search');
      const hit = page.locator('mark.search-hit-highlight');
      const step = label => bar.getByRole('button', { name: label }).click();
      await page.evaluate(() => {
        window.readerFrames = {
          activeHeading() {},
          searchInset(px) { window.searchInset = px / window.devicePixelRatio; }
        };
      });
      const inset = () => page.evaluate(() => window.searchInset);
      assert.equal(await search(8, 1, '取样'), true);
      await expect(hit).toHaveCount(1);
      await expect(hit).toHaveText('SSE');
      await expect(hit).toBeInViewport();
      assert.ok(await hit.evaluate(el => el.parentElement.textContent.includes('JSSE')));
      await expect(bar.locator('.search-position')).toHaveText('4 / 8');
      assert.ok((await hit.boundingBox()).y >= (await bar.boundingBox()).height);
      const normal = await bar.boundingBox();
      await expect.poll(inset).toBe(normal.y + normal.height);
      await step('上一处');
      await expect(bar.locator('code')).toHaveText('![图](./assets/a.png)');
      const expanded = await bar.boundingBox();
      assert.ok(expanded.height > normal.height);
      await expect.poll(inset).toBe(expanded.y + expanded.height);
      await expect(hit).toHaveText('sse');
      await expect(page.locator('textarea, [contenteditable="true"]')).toHaveCount(0);
      await step('下一处');
      await step('下一处');
      await expect(page.locator('blockquote mark')).toHaveText('SSE');
      await step('下一处');
      await expect(page.locator('pre mark')).toHaveText('SSE');
      await step('下一处');
      await expect(page.locator('td mark')).toHaveText('sse');
      await step('下一处');
      await expect(bar.locator('.search-section')).toHaveText('3. SSE 比较');
      await step('下一处');
      await expect(bar.locator('.search-position')).toHaveText('1 / 8');
      assert.equal(await search(22, 2, 'SSE 比较', {}, true), true);
      await expect(bar.locator('.search-position')).toHaveText('2 / 2');
      await page.evaluate(() => window.renderMarkdown(window.day, '', 'dark', 'log', ''));
      await step('上一处');
      await expect(bar.locator('.search-section')).toHaveText('1. SSE 入门');
      await step('关闭搜索定位');
      await expect(bar).toBeHidden();
      await expect.poll(inset).toBe(0);
      await expect(hit).toHaveCount(0);
      assert.equal(await search(7, 1, '取样', { sourceOnly: true }), true);
      await expect(bar.locator('code')).toHaveText('![图](./assets/a.png)');
      assert.equal(await search(8, 2, 'SSE 比较'), false);
      await expect(hit).toHaveCount(0);
      await expect(bar).toBeHidden();
      // Reading may continue well past the active match before following a link.
      await page.evaluate(async () => {
        window.readerVersion = 'v1';
        window.readerDocumentKey = '2026-01-01';
        window.readerFrames.readingPosition = (_, json) => { window.savedPosition = json; };
        window.article = '### 1. Intro\n\nSSE\n\nsse\n\n' + 'text\n\n'.repeat(24) +
          '[[2026-01-02#A B|follow]]\n\n' + 'text\n\n'.repeat(20) +
          '### 2. Other\n\n### 3. Other\n\n> ### Nested\n';
        await window.renderMarkdown(window.article, '', 'light', 'log', '');
      });
      assert.equal(await search(3, 0, 'Intro'), true);
      await step('下一处');
      const link = page.locator('a[data-internal-link]');
      await link.evaluate(el => {
        el.addEventListener('click', event => event.preventDefault(), { once: true });
        el.scrollIntoView({ block: 'center', behavior: 'instant' });
      });
      const before = (await link.boundingBox()).y;
      await link.click();
      assert.equal(await page.evaluate(async () => {
        await window.renderMarkdown('### New', '', 'light', 'log', '');
        await window.renderMarkdown(window.article, '', 'light', 'log', '');
        return window.restoreReadingPosition(window.savedPosition);
      }), true);
      await expect(bar.locator('.search-position')).toHaveText('2 / 2');
      await expect(link).toBeInViewport();
      await expect(hit).not.toBeInViewport();
      assert.ok(Math.abs((await link.boundingBox()).y - before) <= 2);
      assert.equal(await page.evaluate(() => window.scrollToInternalHeading('Other', -1, '')), false);
      assert.equal(await page.evaluate(() => window.scrollToInternalHeading('Nested', -1, '')), false);
      await page.evaluate(() => {
        window.dispatchEvent(new WheelEvent('wheel', { deltaY: 20 }));
        window.scrollTo(0, 0);
        window.dispatchEvent(new Event('resize'));
      });
      await expect(link).not.toBeInViewport();
      assert.equal(await page.evaluate(async () => {
        window.readerVersion = 'v2';
        await window.renderMarkdown('more\n\n' + window.article, '', 'light', 'log', '');
        return window.restoreReadingPosition(window.savedPosition);
      }), true);
      await expect(link).toBeInViewport();
      assert.equal(await page.evaluate(async () => {
        window.readerVersion = 'v3';
        await window.renderMarkdown(window.article + window.article, '', 'light', 'log', '');
        return window.restoreReadingPosition(window.savedPosition);
      }), false);
      await expect(bar).toBeHidden();
    } finally {
      await browser.close();
    }
  });

  test(engine.name() + ' only relocates a changed log when the title and excerpt are unique', async () => {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 620 } });
      await page.route(/^https?:\/\//, route => route.abort());
      await page.goto(new URL('../../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
      const locate = (text, target, query = 'A+B') => page.evaluate(async ({ text, query, target }) => {
        await window.renderMarkdown(text, '', 'light', 'log', '');
        return window.scrollToText(query, false, false, target);
      }, { text, query, target });
      const target = { line: 3, section: 0, title: '样本', changed: true, excerpt: '原文 A+B。' };
      const day = '### 1. 样本\n\n较早 A+B。\n\n### 2. 样本\n\n原文 A+B。';
      const hit = page.locator('mark.search-hit-highlight');
      assert.equal(await locate(day, target), true);
      assert.equal(await hit.evaluate(el => el.parentElement.textContent), target.excerpt);
      assert.equal(await locate(day + '\n\n### 3. 样本\n\n原文 A+B。', target), false);
      await expect(hit).toHaveCount(0);
      assert.equal(await locate('A+B', { line: 1, section: -1 }), true);
      await expect(hit).toHaveText('A+B');
      await expect(page.locator('#reader-search')).toBeHidden();
      assert.equal(await locate('', { line: -1, section: -1, dateLine: '## 2026-01-01' }, '2026'), true);
      await expect(page.locator('#reader-search code')).toHaveText('## 2026-01-01');
      await expect(page.getByRole('button', { name: '下一处' })).toBeHidden();
    } finally {
      await browser.close();
    }
  });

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
