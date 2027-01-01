import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { chromium, webkit } from "@playwright/test";

// Exercise the real IndexedDB transactions in two independent windows.
const source = stripTypeScriptTypes(await readFile(new URL("../lib/local-drafts.ts", import.meta.url), "utf8"));
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch();
  try {
    const context = await browser.newContext();
    await context.route("**/*", route => route.fulfill(route.request().url().endsWith("/drafts.js")
      ? { contentType: "text/javascript", body: source }
      : { contentType: "text/html", body: "<!doctype html><title>Draft test</title>" }));
    const open = async () => {
      const page = await context.newPage();
      await page.goto("http://127.0.0.1/");
      await page.evaluate(async () => { window.drafts = await import("/drafts.js"); });
      return {
        put: entry => page.evaluate(value => window.drafts.putDraft(value), entry),
        list: scope => page.evaluate(key => window.drafts.readDrafts(key), scope),
        remove: entry => page.evaluate(value => window.drafts.removeDraft(value.scope, value.id, value.updatedAt), entry)
      };
    };
    const a = await open(), b = await open();
    const scope = "instance:first";
    const left = { scope, id: "a", kind: "log", label: "合成日志", target: "2026-12-27", baseVersion: "original",
      baseDay: { file: "2026-12_学习日志.md", exists: true, body: "    示例  \n" }, body: "甲窗口", updatedAt: 100 };
    const right = { ...left, id: "b", body: "乙窗口" };
    await Promise.all([a.put(left), b.put(right)]);
    assert.deepEqual(await b.list(scope), [left, right]);
    const revised = { ...left, body: "甲窗口修改", updatedAt: 101 };
    await assert.rejects(b.put(revised));
    await a.put(revised);
    await assert.rejects(a.put(left));
    await assert.rejects(a.remove({ ...left, updatedAt: undefined }));
    await b.remove(left);
    await b.remove(right);
    assert.deepEqual(await b.list(scope), [revised]);

    const other = { ...left, scope: "instance:second" };
    await b.put(other);
    await a.remove(revised);
    assert.deepEqual(await b.list(scope), []);
    assert.deepEqual(await a.list(other.scope), [other]);
    const note = { scope, id: "c", kind: "note", label: "合成随记", target: "", body: "记录", baseVersion: null, updatedAt: 1 };
    await b.put(note);
    await b.put({ ...note, target: "existing", updatedAt: 2 });
    await a.remove(note);
    assert.equal((await a.list(scope))[0].target, "existing");
    console.log(engine.name(), "two-window drafts, stale removal, workspace isolation and note retargeting passed");
  } finally {
    await browser.close();
  }
}
