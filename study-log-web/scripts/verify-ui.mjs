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
      for (const [width, height] of [[320, 568], [390, 844], [768, 540], [1024, 600], [1060, 684], [1440, 900], [1920, 1080]]) {
        await page.setViewportSize({ width, height });
        await page.emulateMedia({ reducedMotion: width < 768 ? 'reduce' : 'no-preference' });
        const dark = width === 390 || width === 1024;
        await button(dark ? '夜间' : '日间').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', dark ? 'dark' : 'light');
        await button('丢弃修改').click();
        const dialog = page.getByRole('alertdialog');
        await expect(dialog).toBeVisible();
        await expect(button('取消')).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(button('丢弃')).toBeFocused();
        expect(await dialog.evaluate(el => {
          const box = el.getBoundingClientRect();
          return box.x >= 0 && box.y >= 0 && box.right <= innerWidth && box.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1;
        })).toBe(true);
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
        await expect(button('丢弃修改')).toBeFocused();
        expect(await page.evaluate(() => document.body.style.overflow)).toBe('');
      }
      expect(errors).toEqual([]);
      console.log(engine.name(), 'feedback, inline status, theme, focus and dialog bounds passed');
    } finally {
      await browser.close();
    }
  }
} finally {
  site.close();
}
