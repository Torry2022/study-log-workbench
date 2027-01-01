import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserScope } from '../../../test/browser/browser-scope.mjs';

test('preview can take a single paragraph without replacing the other six sections or writing on its own', async () => {
  const browser = await createBrowserScope(process.env.BROWSER_ENGINE || 'chromium');
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(3000);
    await page.addInitScript(() => {
      window.applied = [];
      window.backupFrames = {
        modified: (revision, dirty, preview) => { window.pending = { revision, dirty, preview }; },
        apply: (revision, text) => window.applied.push({ revision, text })
      };
    });
    await page.goto(new URL('../../../entry/src/main/resources/rawfile/editor/backup.html', import.meta.url).href);
    const sections = Array.from({ length: 7 }, (_, i) => '### 第' + (i + 1) + '节\n\n正文' + (i + 1));
    const first = sections[0], all = sections.join('\n\n');
    const render = async (left, right, options) => page.evaluate(([a, b, o]) => {
      document.documentElement.classList.toggle('single-column', innerWidth < 760);
      document.documentElement.dataset.backupSide = 'current';
      window.renderBackup(a, b, false, '', { revision: 7, ...o });
    }, [left, right, options]);
    const button = name => page.getByRole('button', { name, exact: true });
    for (const width of [1000, 390, 320]) {
      await page.setViewportSize({ width, height: 440 });
      await render(all, first + '更正', { conflict: true, base: first });
      assert.equal(await page.locator('.row.changed .current code').first().textContent(), '正文1');
      assert.equal(await page.locator('.other-side').last().textContent(), '### 第7节\n\n正文7');
      await button('编辑前').click();
      assert.equal(await page.locator('main pre').textContent(), first);
      await button('返回对照').click();
      await button('选用本机').first().click();
      assert.equal(await button('已选用').count(), 1);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      if (width < 760) {
        await page.evaluate(() => window.scrollTo(0, 160));
        for (const side of ['current', 'historical']) {
          await page.evaluate(value => document.documentElement.dataset.backupSide = value, side);
          assert.equal(await page.evaluate(() => window.scrollY), 160);
          if (side === 'historical') {
            assert.ok(await page.getByText('仅见于当前已保存').count());
            assert.match(await page.locator('.other-side').last().innerText(), /第7节/);
          }
        }
      }
      await button('预览结果').click();
      const answer = page.getByRole('textbox');
      const expected = all.replace(first, first + '更正');
      assert.equal(await answer.inputValue(), expected);
      await answer.fill(expected + '手改');
      await button('返回对照').click();
      await button('已选用').click();
      await button('取消').click();
      await button('预览手改').click();
      assert.equal(await answer.inputValue(), expected + '手改');
      assert.deepEqual(await page.evaluate(() => window.applied), []);
      await button('带回编辑').click();
      assert.deepEqual(await page.evaluate(() => window.applied.splice(0)), [{ revision: 7, text: expected + '手改' }]);
      await render(all.replace('正文1', '尚未保存'), all.replace('正文7', '旧段'), { draft: true });
      await button('选用历史').last().click();
      await button('预览结果').click();
      assert.equal(await answer.inputValue(), all.replace('正文1', '尚未保存').replace('正文7', '旧段'));
    }
    await render('开头\n\n    ab\n    cd', '开头\n\n\n    ab\n    cd', {});
    assert.equal(await page.locator('.row.changed .current small').textContent(), '段前换行 2 次');
    assert.equal(await page.locator('.row.changed .historical small').textContent(), '段前换行 3 次');
    assert.ok((await page.locator('.row.changed .current code').textContent()).endsWith('    ab\n    cd'));
    await button('选用历史').click();
    await button('预览结果').click();
    assert.equal(await page.getByRole('textbox').inputValue(), '开头\n\n\n    ab\n    cd');
    await render('双方更正甲', '双方更正乙', { conflict: true, base: '原文' });
    assert.equal(await page.getByText('此节两边都有修改').count(), 1);
    await button('预览结果').click();
    assert.equal(await button('带回编辑').isDisabled(), true);
    await page.getByRole('textbox').fill('两边核对后改写');
    await button('带回编辑').click();
    assert.deepEqual(await page.evaluate(() => window.applied), []);
    await button('确认替换草稿').click();
    assert.deepEqual(await page.evaluate(() => window.applied.splice(0)), [{ revision: 7, text: '两边核对后改写' }]);
    await render('<img src=1 onerror=alert(1)>', '<script>bad()</script>', {});
    assert.equal(await page.locator('main img,main script').count(), 0);
  } finally { await browser.close(); }
});
