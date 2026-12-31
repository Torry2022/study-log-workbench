import { chromium, webkit, expect } from '@playwright/test';
import { preview } from './ui-preview.mjs';

const site = await preview();
try {
  for (const engine of [chromium, webkit]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ locale: 'zh-CN' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      const button = name => page.getByRole('button', { name, exact: true });
      await page.goto(site.url);
      await page.evaluate(() => document.fonts.ready);
      const trigger = button('切换主题模式');
      await trigger.focus();
      await page.keyboard.press('ArrowDown');
      const menu = page.locator('.theme-popover');
      await expect(menu.locator('button').first()).toBeFocused();
      await page.keyboard.press('ArrowUp');
      await expect(button('夜间模式')).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(trigger).toBeFocused();
      await expect(menu).toHaveCount(0);
      await page.reload();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await trigger.click();
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
      await trigger.click();
      await page.locator('h1').click();
      await expect(menu).toHaveCount(0);
      await button('跟随系统').click();
      await page.emulateMedia({ colorScheme: 'light' });
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      const toast = page.locator('.toast');
      await button('保存').click();
      await expect(toast).toHaveText('设置已保存');
      await expect(toast).toHaveCSS('animation-name', 'toast-enter');
      await expect(toast).toHaveCount(0, { timeout: 6500 });
      await button('模拟失败').click();
      await expect(toast).toHaveAttribute('role', 'alert');
      await button('重试').click();
      await expect(toast).toHaveText('设置已保存');
      await button('模拟失败').click();
      await button('关闭提示').click();
      await expect(toast).toHaveCount(0);
      await button('切换提示').click();
      await expect(page.locator('.preview-alert')).toBeVisible();
      await button('切换提示').click();
      await expect(page.locator('.preview-alert')).toHaveCount(0);
      await button('切换加载状态').click();
      await expect(page.locator('.workspace-state-loading')).toBeVisible();
      await button('加载失败').click();
      await button('重新加载').click();
      await expect(page.locator('.workspace-state-loading')).toBeVisible();
      await expect(button('正在保存')).toBeDisabled();
      await expect(button('已保存')).toBeDisabled();
      const overlay = page.getByRole('dialog');
      const settled = async panel => {
        await expect(panel).toBeVisible();
        await panel.evaluate(async el => {
          await new Promise(resolve => requestAnimationFrame(resolve));
          await Promise.allSettled([...el.getAnimations(), ...el.parentElement.getAnimations()].map(a => a.finished));
        });
        const bounds = await panel.evaluate(el => {
          const r = el.getBoundingClientRect();
          return r.x >= -1 && r.y >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 &&
            [el, ...el.querySelectorAll('.ui-dialog-content, .ui-dialog-actions, .diagnostics-footer, .diagnostics-body')]
              .every(node => node.scrollWidth <= node.clientWidth + 1 && node.getBoundingClientRect().bottom <= r.bottom + 1);
        });
        expect(bounds, await panel.getAttribute('aria-label') + ' ' + JSON.stringify(page.viewportSize())).toBe(true);
      };
      const closeWindow = async () => {
        await page.keyboard.press('Escape');
        await expect(overlay).toHaveCount(0);
        expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
      };
      // Exercise a toolbar pinned to the page while the top-level document is scrolled.
      await page.evaluate(() => {
        const section = document.createElement('section');
        section.id = 'scrolled-workspace';
        section.style.height = '200vh';
        const toolbar = document.createElement('div');
        toolbar.style.cssText = 'position:sticky;top:0;height:40px';
        section.append(toolbar);
        document.body.prepend(section);
        window.scrollTo({ top: 480, behavior: 'instant' });
      });
      const toolbarTop = () => page.locator('#scrolled-workspace > div').evaluate(el => el.getBoundingClientRect().top);
      await expect.poll(toolbarTop).toBe(0);
      await button('设置').evaluate(el => el.click());
      await settled(overlay);
      expect(await toolbarTop()).toBe(0);
      await page.mouse.move(8, 8);
      await page.mouse.wheel(0, 420);
      await page.waitForTimeout(150);
      expect(await page.evaluate(() => window.scrollY)).toBe(480);
      await closeWindow();
      expect(await toolbarTop()).toBe(0);
      expect(await page.evaluate(() => window.scrollY)).toBe(480);
      await page.evaluate(() => {
        document.getElementById('scrolled-workspace').remove();
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      for (const [width, height] of [[320, 568], [390, 844], [768, 540], [844, 390], [1024, 600], [1060, 684], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: width < 768 ? 'reduce' : 'no-preference' });
        const dark = width === 390 || width === 1024;
        await button(dark ? '夜间' : '日间').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
        if (width === 320 || width === 1440) {
          await button('内部链接').click();
          await settled(overlay);
          const search = overlay.getByRole('combobox');
          const choices = overlay.getByRole('option');
          await expect(search).toHaveValue('检索');
          await expect(choices.first().locator('mark')).toHaveText('检索');
          await button('展开上下文').click();
          await expect(choices.first()).toContainText('查看后文');
          await button('收起上下文').click();
          await expect(choices.nth(1)).toBeDisabled();
          await search.fill('换词');
          await expect(choices.first()).toBeEnabled();
          await search.press('ArrowDown');
          await search.press('Enter');
          await expect(toast).toHaveText('检索练习显示为检索');
          await button('内部链接').click();
          await button('链接整篇日志').click();
          await expect(toast).toHaveText('2026-03-23显示为检索');
        }
        await button('丢弃修改').click();
        const dialog = page.getByRole('alertdialog');
        await expect(dialog).toBeVisible();
        await expect(button('取消')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(button('丢弃')).toBeFocused();
        await settled(dialog);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(button('丢弃修改')).toBeFocused();
        expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
        await button('重点标注').click();
        const comparison = overlay.locator('.highlight-comparison-scroll');
        await settled(overlay);
        expect(await comparison.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        await expect(comparison.locator('.diff-bold-token')).toHaveCount(64);
        if ((await overlay.boundingBox()).width <= 800) {
          await expect(button('标注后')).toHaveAttribute('aria-pressed', 'true');
          await comparison.evaluate(el => { el.scrollTop = 470; });
          const offset = () => comparison.locator('.diff-pair').nth(6).evaluate(el => el.getBoundingClientRect().top);
          const line = await offset();
          await button('原文').click();
          await expect(comparison.locator('.diff-bold-token').first()).toBeHidden();
          expect(await offset()).toBeCloseTo(line, 0);
          expect(await comparison.evaluate(el => el.scrollTop)).toBe(470);
        } else {
          await expect(overlay.getByRole('columnheader')).toHaveCount(2);
          await expect(button('原文')).toBeHidden();
        }
        await closeWindow();
        for (const name of ['小型表单', '表单', '详情', '阅读', '选择器', '工作窗口']) {
          await button(name).click();
          await settled(overlay);
          await expect(button('完成')).toBeInViewport({ ratio: 0.99 });
          if (name === '详情') {
            const more = button('更多操作');
            await more.click();
            await expect(button('查看说明')).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(button('查看说明')).toHaveCount(0);
            await expect(more).toBeFocused();
            await expect(overlay).toBeVisible();
          }
          if (name === '表单') {
            const field = overlay.locator('#entry');
            await field.fill('test');
            await button('显示密码').click();
            await expect(field).toHaveAttribute('type', 'text');
            await button('隐藏密码').click();
            await expect(field).toHaveAttribute('type', 'password');
            await field.focus();
            await page.keyboard.press('Escape');
            await expect(button('取消')).toBeFocused();
            await page.keyboard.press('Escape');
            await expect(dialog).toHaveCount(0);
            await expect(field).toBeFocused();
            expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
            await page.mouse.click(4, 4);
            await button('丢弃').click();
            await expect(overlay).toHaveCount(0);
          } else await closeWindow();
          await expect(button(name)).toBeFocused();
        }
        await button('设置').click();
        await settled(overlay);
        const before = await overlay.boundingBox();
        await button('关于').click();
        await button('诊断日志').click();
        await settled(overlay);
        if (width >= 1024) expect(await overlay.boundingBox()).toEqual(before);
        await button('7 天').click();
        await expect(button('7 天')).toHaveAttribute('aria-pressed', 'true');
        await expect(button('导出日志')).toBeInViewport({ ratio: 0.99 });
        await closeWindow();
        await button('快捷面板').click();
        await settled(overlay);
        await button('使用帮助').click();
        await expect(overlay).toHaveAccessibleName('使用帮助');
        await page.keyboard.press('Escape');
        await expect(overlay).toHaveAccessibleName('应用设置');
        await button('关于').click();
        await button('诊断日志').click();
        await button('返回').click();
        await expect(button('诊断日志')).toBeVisible();
        await button('返回').click();
        await expect(overlay).toHaveAccessibleName('应用设置');
        await closeWindow();
        await expect(button('快捷面板')).toBeFocused();
      }
      // Simulate a phone keyboard that shrinks and pans the visual viewport.
      await page.setViewportSize({ width: 390, height: 844 });
      await button('表单').click();
      await overlay.locator('#entry').focus();
      await page.evaluate(() => {
        Object.defineProperties(visualViewport, { height: { value: 296 }, offsetTop: { value: 44 } });
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await expect(page.locator('html')).toHaveAttribute('data-mobile-keyboard', 'open');
      await settled(overlay);
      const bounds = await overlay.boundingBox();
      expect(bounds.y >= 44 && bounds.y + bounds.height <= 340).toBe(true);
      await closeWindow();
      expect(errors).toEqual([]);
      console.log(engine.name(), 'feedback, inline status, theme, focus and dialog bounds passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  site.close();
}
