import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium, expect } from "@playwright/test";

const root = await fs.mkdtemp(path.join(os.tmpdir(), "study-log-note-writes-"));
const portCheck = http.createServer();
portCheck.listen(0, "127.0.0.1");
await once(portCheck, "listening");
const port = portCheck.address().port;
await new Promise(resolve => portCheck.close(resolve));
const url = "http://127.0.0.1:" + port + "/study-log";
const data = path.join(root, "data");
await fs.mkdir(data);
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
  const page = await browser.newPage();
  const login = await page.request.post(url + "/api/auth/login", { data: { password } });
  assert.ok(login.ok());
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
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    server.kill();
    await once(server, "exit");
  }
  if (path.dirname(root) === path.resolve(os.tmpdir()) && path.basename(root).startsWith("study-log-note-writes-")) {
    await fs.rm(root, { recursive: true, force: true });
  }
}
