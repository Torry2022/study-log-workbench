import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium, expect, webkit } from "@playwright/test";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "study-log-editor-writes-"));
const portCheck = http.createServer();
portCheck.listen(0, "127.0.0.1");
await once(portCheck, "listening");
const port = portCheck.address().port;
await new Promise(resolve => portCheck.close(resolve));
const url = "http://127.0.0.1:" + port + "/study-log";
const data = path.join(root, "data");
await fs.mkdir(data);
await fs.writeFile(path.join(data, "2026-01_学习日志.md"),
  "## 2026-01-15\n\n当天的正文\n\n---\n\n## 2026-01-16\n\n次日的正文\n");
await fs.writeFile(path.join(data, "2025-12_学习日志.md"),
  "## 2025-12-6\n\n当天记录\n\n---\n\n## 2025-12-07\n\n次日正文\n");
await fs.writeFile(path.join(data, ".instance.json"), JSON.stringify({ schemaVersion: 1, id: randomUUID() }));
const password = randomUUID();
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)], {
  cwd: path.resolve(import.meta.dirname, ".."), windowsHide: true, stdio: "ignore",
  env: { ...process.env, LOG_ROOT: data, BACKUP_ROOT: path.join(root, "backups"), APP_PASSWORD: password,
    SESSION_SECRET: randomUUID(), COOKIE_SECURE: "false", WORKSPACE_IDENTITY_URL: "", AI_SETTINGS_ROOT: path.join(root, "settings") }
});
let browser;
try {
  await expect.poll(async () => (await fetch(url).catch(() => null))?.status, { timeout: 20000 }).toBe(200);
  browser = await chromium.launch();
  for (const verify of [verifyNoteWrites, verifyNoteImages, verifyLogWrites, verifyDayBoundary, verifyLoginExpiry, verifyPeerLogout]) {
    const context = await browser.newContext();
    const page = await context.newPage();
    const login = await page.request.post(url + "/api/auth/login", { data: { password } });
    assert.ok(login.ok());
    await verify(page);
    await context.close();
  }
  await browser.close();
  browser = await webkit.launch();
  const narrow = await browser.newPage({ viewport: { width: 320, height: 640 } });
  assert.ok((await narrow.request.post(url + "/api/auth/login", { data: { password } })).ok());
  await narrow.goto(url + "?view=notes");
  await narrow.locator(".notes-new-mobile").click();
  await expect(narrow.locator(".notes-composer")).toBeVisible();
  await narrow.evaluate(() => document.fonts.ready);
  assert.ok(await narrow.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await expect(narrow.locator('.notes-composer input[type="datetime-local"]')).toBeInViewport({ ratio: 1 });
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith("study-log-editor-writes-")) {
    await fs.rm(root, { recursive: true, force: true });
  }
}

async function verifyNoteWrites(page) {
  const list = async () => (await (await page.request.get(url + "/api/notes")).json()).notes;
  const create = page.getByRole("button", { name: "新建随记", exact: true }).first();
  const body = page.locator(".notes-composer textarea").first();
  const save = page.getByRole("button", { name: "保存随记" });
  await page.goto(url + "?view=notes");
  await create.click();
  await body.fill("第一次记录");
  const pending = Promise.withResolvers();
  const writes = [];
  await page.route("**/api/notes", async route => {
    const method = route.request().method();
    if (method === "GET") return route.continue();
    writes.push(method);
    const response = await route.fetch();
    if (writes.length === 1) {
      await pending.promise;
      return route.abort();
    }
    await route.fulfill({ response });
  });
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  await body.fill("请求返回前继续输入");
  pending.resolve();
  await expect(save).toBeEnabled();
  await expect(body).toHaveValue("请求返回前继续输入");
  assert.deepEqual((await list()).map(note => note.body), ["第一次记录"]);
  await save.click();
  await expect(body).toBeHidden();
  assert.deepEqual(writes, ["POST", "PATCH"]);
  assert.deepEqual((await list()).map(note => note.body), ["请求返回前继续输入"]);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".notes-new-mobile").click();
  await body.fill("检查字段限制");
  await page.locator(".notes-composer textarea").last().fill(Array.from({ length: 31 }, (_, i) => String(i)).join("\n"));
  await save.click();
  const warning = page.getByText(/来源最多可填写/).first();
  await expect(warning).toBeInViewport();
  await expect(body).toHaveValue("检查字段限制");
  await expect(page.locator(".back-to-top-control")).toBeHidden();
  assert.equal((await list()).length, 1);
}

async function verifyNoteImages(page) {
  await page.goto(url + "?view=notes");
  await page.getByRole("button", { name: "新建随记", exact: true }).first().click();
  const fields = page.locator(".notes-composer textarea");
  const body = fields.first(), insight = fields.nth(1);
  const save = page.getByRole("button", { name: "保存随记", exact: true });
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32"/></svg>';
  const pending = Promise.withResolvers();
  let uploading = false;
  await page.route("**/api/assets/upload", async route => {
    uploading = true;
    await pending.promise;
    await route.continue();
  }, { times: 1 });
  await body.fill("原文");
  await body.press("End");
  await page.locator('.notes-composer input[type="file"]').setInputFiles({
    name: "attachment.svg", mimeType: "image/svg+xml", buffer: Buffer.from(svg)
  });
  await expect.poll(() => uploading).toBe(true);
  await body.pressSequentially("123");
  await insight.fill("编辑时切换输入框");
  await expect(save).toBeDisabled();
  pending.resolve();
  await expect(body).toHaveValue(/原文123\n!\[.*assets\/notes\//);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(insight).toBeFocused();

  await body.focus();
  await insight.evaluate((element, image) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([image], "drop.svg", { type: "image/svg+xml" }));
    element.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }));
  }, svg);
  await expect(insight).toHaveValue(/assets\/notes\//);
  await expect(body).toBeFocused();
  await save.click();
  await expect(body).toBeHidden();
  const { notes } = await (await page.request.get(url + "/api/notes")).json();
  const saved = notes.find(row => row.body.startsWith("原文123"));
  assert.equal(saved.body.match(/assets\/notes\//g).length, 1);
  assert.match(saved.insight, /编辑时切换输入框/);
  assert.match(saved.insight, /assets\/notes\//);
}

async function verifyDayBoundary(page) {
  const date = "2025-12-06";
  const read = async date => (await (await page.request.get(url + "/api/logs/day?date=" + date)).json()).day.content;
  const original = await read(date);
  const nextDate = "2025-12-07";
  const next = await read(nextDate);
  assert.match(next, /次日正文/);
  const editor = page.locator(".cm-content:visible").last();
  const save = page.getByRole("button", { name: "保存", exact: true }).first();
  await page.goto(url + "?view=log&date=" + date);
  await page.getByRole("button", { name: "源码", exact: true }).first().click();
  await expect(editor).toContainText("当天记录");
  const writes = [];
  page.on("request", request => {
    if (request.url().endsWith("/api/logs/day") && request.method() !== "GET") writes.push(request.method());
  });
  await editor.click();
  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("\n\n" + "补写内容\n".repeat(80) + "~~~js\nconst value = 1;");
  await save.click();
  const feedback = page.getByText(/正文第 83 行.*代码块/).first();
  await expect(feedback).toBeVisible();
  await expect.poll(async () => {
    const line = await editor.locator(".cm-activeLine").boundingBox();
    const toast = await feedback.boundingBox();
    return line && toast && line.y + line.height < toast.y;
  }).toBe(true);
  await expect(editor.locator(".cm-activeLine")).toContainText("~~~js");
  await expect(editor).toBeFocused();
  assert.equal(writes.length, 0);
  assert.equal(await read(date), original);
  assert.equal(await read(nextDate), next);

  await page.keyboard.press("Control+End");
  await page.keyboard.insertText("\n~~~");
  await page.route("**/api/logs/day", route => route.fulfill({
    status: 400, json: { error: "请核对正文", line: 84 }
  }), { times: 1 });
  await save.click();
  await expect(page.getByText("请核对正文", { exact: true }).first()).toBeVisible();
  await expect(editor.locator(".cm-activeLine")).toContainText("const value");
  await expect.poll(async () => {
    const { origins } = await page.context().storageState({ indexedDB: true });
    return origins.some(origin => origin.indexedDB?.some(db => db.stores.some(store =>
      store.name === "drafts" && store.records.some(row => row.value.body.endsWith("const value = 1;\n~~~")))));
  }).toBe(true);
  assert.equal(await read(date), original);
  await save.click();
  await expect(save).toBeDisabled();
  assert.equal(writes.length, 2);
  assert.match(await read(date), /const value = 1;/);
  assert.equal(await read(nextDate), next);
}

async function verifyLogWrites(page) {
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const editor = page.locator(".cm-content:visible").last();
  const save = button("保存");
  const read = async date => (await (await page.request.get(url + "/api/logs/day?date=" + date)).json()).day;
  const append = async text => {
    await editor.click();
    await page.keyboard.press("Control+End");
    await page.keyboard.insertText(text);
    await expect(editor).toContainText(text);
  };
  const first = "2026-01-15";
  const second = "2026-01-16";
  await page.goto(url + "?view=log&date=" + first);
  await button("源码").click();
  await expect(editor).toContainText("当天的正文");
  // A quick close can reach beforeunload before the debounce or maximum timer fires.
  await page.clock.install({ time: new Date("2026-01-17T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-17T00:01:00Z"));
  await append("保留的修改");
  await page.evaluate(() => window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
  await expect.poll(async () => {
    const { origins } = await page.context().storageState({ indexedDB: true });
    return origins.some(origin => origin.indexedDB?.some(db => db.stores.some(store =>
      store.name === "drafts" && store.records.some(row => row.value.body.includes("保留的修改")))));
  }).toBe(true);
  await page.clock.resume();
  await page.goto(url + "?view=log&date=" + second);
  await button("保留草稿").click();
  await button("源码").click();
  await expect(editor).toContainText("次日的正文");
  await page.getByRole("button", { name: /^01-15/ }).first().click();
  await expect(editor).toContainText("保留的修改");
  const writes = [];
  await page.route("**/api/logs/day*", async route => {
    if (route.request().method() === "GET") return route.continue();
    const response = await route.fetch();
    writes.push(response.status());
    if (writes.length === 1) return route.abort();
    return route.fulfill({ response });
  });
  await save.click();
  await expect.poll(() => writes.length).toBe(1);
  await expect(save).toBeDisabled();
  await expect(editor).toContainText("保留的修改");
  assert.match((await read(first)).content, /保留的修改/);

  // Changing another day in a shared file must not force a manual merge.
  const replace = async (date, content) => {
    const previous = await read(date);
    const response = await page.request.put(url + "/api/logs/day", {
      headers: { origin: new URL(url).origin },
      data: { date, content, baseVersion: previous.version }
    });
    assert.equal(response.status(), 200);
  };
  // Leave on purpose, then return after a different day in the same file changed.
  await append("当天的第二次编辑");
  await page.getByRole("button", { name: /^01-16/ }).first().click();
  await button("保留草稿并离开").click();
  await expect(editor).toContainText("次日的正文");
  await replace(second, "另一处修改了次日");
  await page.getByRole("button", { name: /^01-15/ }).first().click();
  await expect(editor).toContainText("当天的第二次编辑");
  assert.equal(writes.length, 1);
  await save.click();
  await expect.poll(() => writes.length).toBe(3);
  await expect(save).toBeDisabled();
  assert.deepEqual(writes, [200, 409, 200]);
  assert.match((await read(first)).content, /当天的第二次编辑/);
  assert.match((await read(second)).content, /另一处修改了次日/);

  // Start editing before the peer write. The previous save can still be refreshing the day.
  await append("本机的新修改");
  await replace(first, "另一处修改了当天");
  await expect(editor).not.toContainText("另一处修改了当天");
  await save.click();
  await expect(page.getByText(/这篇日志已在别处修改/).first()).toBeVisible();
  assert.deepEqual(writes, [200, 409, 200, 409]);
  assert.match((await read(first)).content, /另一处修改了当天/);
  const review = page.locator(".log-review");
  await expect(review.locator(".revision-pair .current").first()).toContainText("另一处修改了当天");
  await expect(review.locator(".revision-pair .historical").first()).toContainText("本机的新修改");
  await review.getByRole("button", { name: "编辑前", exact: true }).filter({ visible: true }).click();
  await expect(review.locator(".revision-original")).toContainText("当天的第二次编辑");
  await expect(review.locator(".revision-original")).not.toContainText("本机的新修改");
  await review.getByRole("button", { name: "返回对比" }).click();
  await review.getByRole("checkbox").first().check();
  await review.getByRole("button", { name: /^预览结果/ }).click();
  await expect(review.getByLabel("编辑结果")).toHaveValue(/本机的新修改/);
  assert.equal(writes.length, 4);
  await review.getByRole("button", { name: "返回对比" }).click();
  await button("重新核对").click();
  await expect(button("重新核对")).toBeEnabled();
  await button("继续编辑").click();
  await expect(editor).toContainText("本机的新修改");
  assert.equal(writes.length, 4);
  await expect(review).toBeHidden();
  await save.click();
  await review.getByRole("checkbox").first().check();
  await review.getByRole("button", { name: /^预览结果/ }).click();
  const preview = review.getByLabel("编辑结果");
  const chosen = (await preview.inputValue()).trimEnd();
  await preview.fill(chosen + "\n\n### 后补小节\n\n保留这一段");
  await review.getByRole("button", { name: "带回编辑" }).click();
  await expect(review).toBeHidden();
  await expect(editor).toContainText("保留这一段");
  assert.match((await read(first)).content, /另一处修改了当天/);
  await save.click();
  await expect(save).toBeDisabled();
  const written = (await read(first)).content;
  assert.match(written, /保留这一段/);

  // Take only the old paragraph into the working copy. The added section and
  // the unsaved edit at the end must survive until the user decides to save.
  await append("手工补记");
  await page.getByRole("button", { name: /历史版本/ }).filter({ visible: true }).first().click();
  const history = page.locator(".backup-dialog");
  await expect(history.getByRole("checkbox")).toHaveCount(2);
  await history.getByRole("checkbox").first().check();
  await history.getByRole("button", { name: /^预览结果/ }).click();
  await expect(history.getByLabel("编辑结果")).toHaveValue("另一处修改了当天\n\n### 后补小节\n\n保留这一段手工补记");
  await history.getByRole("button", { name: "带回编辑" }).click();
  await expect(history).toBeHidden();
  await expect(editor).toContainText("另一处修改了当天");
  assert.equal((await read(first)).content, written);
  await save.click();
  await expect(save).toBeDisabled();
  assert.match((await read(first)).content, /另一处修改了当天\n\n### 后补小节\n\n保留这一段手工补记/);
  assert.match((await read(second)).content, /另一处修改了次日/);
}

async function verifyLoginExpiry(page) {
  const button = name => page.getByRole("button", { name, exact: true }).first();
  const draftIds = () => page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("study-log-editor-drafts");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const rows = db.transaction("drafts").objectStore("drafts").getAllKeys();
    db.close();
    return new Promise((resolve, reject) => {
      rows.onsuccess = () => resolve(rows.result);
      rows.onerror = () => reject(rows.error);
    });
  });
  for (const kind of ["log", "notes"]) {
    const journal = kind === "log";
    const path = journal ? "**/api/logs/day" : "**/api/notes";
    const save = button(journal ? "保存" : "保存随记");
    const editor = journal ? page.locator("main .cm-content") : page.locator(".notes-composer textarea").first();
    const text = journal ? "重新登录前编辑的日志" : "重新登录前编辑的随记";
    await page.goto(url + "?view=" + kind + "&date=2026-01-16");
    await button(journal ? "源码" : "新建随记").click();
    if (journal) {
      await editor.press("Control+End");
      await page.keyboard.insertText("撤销后立即刷新");
      await expect.poll(draftIds).toHaveLength(1);
      await editor.press("Control+z");
      await expect(save).toBeDisabled();
      await page.reload();
      await expect(button("源码")).toBeEnabled();
      assert.deepEqual(await draftIds(), []);
      await expect(button("保留草稿")).toBeHidden();
      await button("源码").click();
      await editor.press("Control+End");
      await page.keyboard.insertText(text);
    } else await editor.fill(text);
    await expect.poll(draftIds).toHaveLength(1);
    const before = await draftIds();
    await page.route(path, route => route.request().method() === "GET" ? route.continue()
      : route.fulfill({ status: 401, json: { error: "Unauthorized" } }));
    await save.click();
    await page.getByLabel("访问密码", { exact: true }).fill(password);
    await page.unroute(path);
    await button("登录").click();
    if (journal) await expect(editor).toContainText(text);
    else await expect(editor).toHaveValue(text);
    await expect(save).toBeEnabled();
    await expect(button("保留草稿")).toBeHidden();
    assert.deepEqual(await draftIds(), before);
    await save.click();
    await expect.poll(draftIds).toEqual([]);
    await page.reload();
    await expect(page.getByText(text, { exact: false }).filter({ visible: true }).first()).toBeVisible();
    await expect(button("保留草稿")).toBeHidden();
  }
}

async function verifyPeerLogout(page) {
  const peer = await page.context().newPage();
  await Promise.all([page, peer].map(tab => tab.goto(url + "?view=log&date=2026-01-16")));
  await page.getByRole("button", { name: "源码", exact: true }).click();
  const editor = page.locator("main .cm-content").first();
  const text = "另一标签页退出前的编辑";
  await editor.press("Control+End");
  await page.keyboard.insertText(text);
  await expect(editor).toContainText(text);
  await peer.getByRole("button", { name: /^退出(登录)?$/ }).click();
  await expect(peer.getByLabel("访问密码", { exact: true })).toBeVisible();
  await expect(page.getByLabel("访问密码", { exact: true })).toBeVisible();
  await expect(editor).toBeHidden();
  await page.getByLabel("访问密码", { exact: true }).fill(password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await page.getByRole("button", { name: "继续编辑", exact: true }).click();
  await expect(editor).toContainText(text);
  await expect(page.getByRole("button", { name: "保存", exact: true })).toBeEnabled();
}
