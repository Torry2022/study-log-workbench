import fs from "node:fs/promises";
import path from "node:path";
import assert from "node:assert/strict";
import { parseEnv } from "node:util";
import { createRequire } from "node:module";
import { clickLogAction } from "./browser-log-actions.mjs";

const require = createRequire(new URL("../study-log-web/package.json", import.meta.url));
const { chromium, expect } = require("@playwright/test");
const [root, base = "http://127.0.0.1:3561/study-log"] = process.argv.slice(2);
if (!root || !path.isAbsolute(root) || !["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw Error("Local fixture required");
const env = parseEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
const browser = await chromium.launch();
const dates = ["2024-02-17", "2024-03-13", "2024-04-02"];
const filler = "用于拉开阅读位置与匹配行的合成段落。\n\n".repeat(23);
const sections = Array.from({ length: 110 }, (_, i) => `### 合成路径 TrailTest${i + 1}\n\n段落 ${i + 1}\n\n`);
sections[63] += "[普通链接](https://example.invalid/TrailSourceOnly)\n\n" + filler + "从这里读到 [[2024-03-13#上半篇|另一篇]]，还可读 [[2024-04-02|新分支]]。\n\n" + filler;
const logs = [sections.join(""), `### 上半篇\n\n${filler}继续看 [[#下半篇|下半篇的说明]]。\n\n${filler}### 下半篇\n\n${filler}`,
  "### 示例\n\n[[2026-01-15#2. 同名小节|有多个结果]]"];
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const button = name => page.getByRole("button", { name, exact: true }).filter({ visible: true });
    const link = name => page.getByRole("link", { name, exact: true });
    const counter = page.getByLabel("当前匹配", { exact: true });
    const input = page.getByRole("combobox", { name: "搜索全部日志", exact: true });
    const top = item => item.evaluate(node => node.getBoundingClientRect().top);
    const open = async item => {
      await expect(page.locator(".workspace-transition-snapshot")).toHaveCount(0);
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const before = await item.evaluate(node => {
        node.scrollIntoView({ block: "center", behavior: "instant" });
        return node.getBoundingClientRect().top;
      });
      await item.click();
      return before;
    };
    const at = date => expect(page).toHaveURL(new RegExp("date=" + date));
    const back = async name => clickLogAction(page, name);
    const aligned = async (item, expected) => expect.poll(async () => Math.abs(await top(item) - expected)).toBeLessThan(3);
    await page.goto(base);
    await page.getByLabel("访问密码").fill(env.APP_PASSWORD);
    await button("登录").click();
    await page.locator(".workspace").waitFor();
    if (width === 1440) {
      for (const [index, date] of dates.entries()) {
        const { day } = await (await page.request.get(base + "/api/logs/day?date=" + date)).json();
        const content = logs[index];
        assert.ok(!day.exists || day.content.includes("合成路径") || day.content.includes("上半篇") || day.content.includes("有多个结果"));
        assert.equal((await page.request.put(base + "/api/logs/day", { data: { date, content, baseVersion: day.version } })).status(), 200);
      }
    }
    await page.goto(base + "?date=" + dates[0]);
    await expect(link("另一篇")).toBeAttached();
    if (width < 1024) await button("全局搜索").click();
    await page.locator(".search-heading-toggle").click();
    await page.locator(".search-case-toggle").click();
    await input.fill("TrailTest"); await input.press("Enter");
    const options = page.locator(".log-search-option");
    await expect(options).toHaveCount(40);
    await options.last().scrollIntoViewIfNeeded();
    await expect(options).toHaveCount(80);
    const candidate = page.locator("#search-candidate-62");
    const rowTop = await open(candidate);
    await expect(counter).toHaveText("63 / 110");
    const original = await link("另一篇").elementHandle();
    await button("下一处").click();
    await expect(counter).toHaveText("64 / 110");
    assert.ok(await original.evaluate(node => node.isConnected), "Changing the hit must not detach internal links");
    await original.dispose();
    let release, started;
    const gate = new Promise(done => { release = done; });
    const pending = new Promise(done => { started = done; });
    await page.route("**/api/logs/day?date=" + dates[2], async route => {
      const response = await route.fetch();
      started(); await gate; await route.fulfill({ response }).catch(() => {});
    }, { times: 1 });
    await open(link("新分支"));
    await pending;
    const first = await open(link("另一篇"));
    release();
    await at(dates[1]);
    const section = page.locator("main .markdown-preview h3").filter({ hasText: "上半篇" }).first();
    await expect.poll(async () => { const y = await top(section); return y > 0 && y < 250; }).toBe(true);
    // A late change above the target should move the viewport only until the user scrolls.
    const landing = await top(section);
    const reflow = margin => section.evaluate(async (node, value) => {
      node.style.marginBlockStart = value;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, margin);
    await reflow("280px");
    await aligned(section, landing);
    await page.mouse.move(width / 2, 500);
    await page.mouse.wheel(0, 220);
    await expect.poll(() => top(section)).toBeLessThan(landing - 100);
    await reflow("310px");
    assert.ok(await top(section) < landing - 80);
    await reflow("");
    const second = await open(link("下半篇的说明"));
    await expect(page).toHaveURL(/heading=.*%E4%B8%8B/);
    await back("返回链接前位置");
    await aligned(link("下半篇的说明"), second);
    await page.route("**/api/logs/day?date=" + dates[0],
      route => route.fulfill({ status: 500, json: { error: "合成来源暂不可用" } }), { times: 1 });
    await back("返回链接前位置");
    await expect(page.getByText("合成来源暂不可用", { exact: true })).toBeVisible();
    await at(dates[1]);
    await aligned(link("下半篇的说明"), second);
    await back("返回链接前位置");
    await at(dates[0]);
    await expect(counter).toHaveText("64 / 110");
    await aligned(link("另一篇"), first);
    await page.goForward(); await at(dates[1]); await aligned(link("下半篇的说明"), second);
    await page.goBack(); await at(dates[0]); await expect(counter).toHaveText("64 / 110");
    await aligned(link("另一篇"), first);
    await link("新分支").click(); await at(dates[2]);
    await link("有多个结果").click();
    const chooser = page.getByRole("dialog", { name: "选择同名小节" });
    await expect(chooser).toContainText("第一处内容");
    await chooser.getByRole("button").filter({ hasText: "第二处内容" }).click();
    await expect(page).toHaveURL(/heading=.*-2/);
    await back("返回链接前位置");
    await expect(page).not.toHaveURL(/heading=/);
    await back("返回链接前位置");
    await at(dates[0]); await expect(counter).toHaveText("64 / 110");
    await button("关闭搜索定位").click();
    await back("返回搜索结果");
    await expect(candidate).toHaveAttribute("aria-selected", "true");
    await expect(options).toHaveCount(80);
    await aligned(candidate, rowTop);
    await expect(input).toHaveValue("TrailTest");
    if (width === 1440) await expect(input).toBeFocused();
    else await expect(input).not.toBeFocused();
    await expect(page.locator(".search-heading-toggle")).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".search-case-toggle")).toHaveAttribute("aria-pressed", "true");
    await page.goForward();
    await expect(page.locator("#global-search-popover")).not.toBeVisible();
    await expect(counter).not.toBeVisible();
    await page.goForward(); await at(dates[2]);
    if (width === 1440) {
      await button("源码").click();
      const editor = page.locator("main .cm-content");
      await editor.press("Control+End");
      await page.keyboard.insertText("\n\n未保存的返回保护");
      await back("返回链接前位置");
      const warning = page.getByRole("alertdialog");
      await expect(warning).toContainText("未保存");
      await warning.getByRole("button", { name: "取消" }).click();
      await at(dates[2]);
      await expect(editor).toContainText("未保存的返回保护");
      await back("返回链接前位置");
      await warning.getByRole("button", { name: "放弃修改" }).click();
      await at(dates[0]);
      await expect(page.locator(".reader-navigator-desktop")).toContainText("返回搜索结果");
      await page.evaluate(() => window.dispatchEvent(new Event("study-log:auth-expired")));
      await page.getByLabel("访问密码").fill(env.APP_PASSWORD);
      await button("登录").click();
      await expect(page.locator(".workspace")).toBeVisible();
      await expect(page.locator(".reader-navigator-desktop")).not.toContainText("返回搜索结果");
    }
    await page.goto(base + "?view=stats&month=2024-03");
    const activity = button("2024-03-13，2 个日志小节");
    await activity.click();
    await page.locator(".stats-day-dialog .stats-entry").filter({ hasText: "上半篇" }).click();
    await at(dates[1]);
    await expect(link("下半篇的说明")).toBeVisible();
    await back("返回统计");
    await expect(page).toHaveURL(/view=stats&month=2024-03/);
    await expect(activity).toBeVisible();

    await page.goto(base + "?date=" + dates[0]);
    await expect(link("另一篇")).toBeAttached();
    if (width < 1024) await button("全局搜索").click();
    await input.fill("TrailSourceOnly"); await input.press("Enter");
    await options.first().click();
    await expect(page.locator(".log-hit-source")).toContainText("TrailSourceOnly");
    const sourceTop = await open(link("另一篇"));
    await at(dates[1]);
    await expect(link("下半篇的说明")).toBeVisible();
    await expect(page.locator(".workspace-transition-snapshot")).toHaveCount(0);
    await expect.poll(async () => { const y = await top(section); return y > 0 && y < 250; }).toBe(true);
    await back("返回链接前位置");
    await at(dates[0]);
    await expect(page.locator(".log-hit-source")).toContainText("TrailSourceOnly");
    await aligned(link("另一篇"), sourceTop);
    assert.deepEqual(errors, []);
    console.log("Passed reading trail", { width, first, second, rowTop });
    await page.close();
  }
} finally { await browser.close(); }
