import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { searchInternalLinkCandidates, verifyInternalLinkTarget } from "../lib/internal-link-search.ts";
import { buildInternalLinkMarkup, normalizeInternalLinkAlias, findInternalLinkHeading, internalLinkHeadings } from "../lib/internal-links.ts";
import { buildMarkdownOutline } from "../lib/markdown-outline.ts";

const require = createRequire(import.meta.url);
const { NextRequest, NextResponse } = require("next/server");

test("navigation prefers exact id or full title before unnumbered text, requiring a choice for duplicates", () => {
  const headings = buildMarkdownOutline("### 1. **并发控制**\n\n### 并发控制\n\n### 2. 并发控制\n\n### 3. 其他标题");
  assert.equal(findInternalLinkHeading(headings, headings[2].id), headings[2]);
  assert.equal(findInternalLinkHeading(headings, "2. 并发控制"), headings[2]);
  assert.equal(findInternalLinkHeading(headings, "并发控制"), headings[1]);
  assert.equal(findInternalLinkHeading([headings[0], headings[2]], "并发控制"), undefined);
  assert.equal(findInternalLinkHeading(headings, "99. 其他标题"), headings[3]);
  const duplicate = buildMarkdownOutline("### 重复\n\n#### 重复\n\n### 重复");
  assert.equal(findInternalLinkHeading(duplicate, "重复"), undefined);
  assert.deepEqual(internalLinkHeadings(duplicate, "重复"), [duplicate[0], duplicate[2]]);
  assert.equal(findInternalLinkHeading(duplicate, duplicate[2].id), duplicate[2]);
  assert.equal(findInternalLinkHeading(headings, ""), undefined);
  assert.equal(findInternalLinkHeading(headings, "不存在"), undefined);
});

test("ordinary internal links preserve date, section and selected aliases", () => {
  const day = { kind: "day", date: "2026-01-15", heading: null, preview: "" };
  const section = { ...day, kind: "heading", heading: "并发控制" };
  assert.equal(buildInternalLinkMarkup(day), "[[2026-01-15]]");
  assert.equal(buildInternalLinkMarkup(section), "[[2026-01-15#并发控制]]");
  assert.equal(buildInternalLinkMarkup(section, "  所选\n 内容  "), "[[2026-01-15#并发控制|所选 内容]]");
  assert.equal(buildInternalLinkMarkup(section, "并发控制"), "[[2026-01-15#并发控制]]");
  assert.equal(buildInternalLinkMarkup({ ...section, headingId: "2-并发控制" }),
    "[[2026-01-15#2-并发控制|并发控制]]");
  assert.equal(normalizeInternalLinkAlias(" \t换行\n别名 "), "换行 别名");
  assert.throws(() => buildInternalLinkMarkup(day, "别名|注入"), /显示文字/);
  assert.throws(() => buildInternalLinkMarkup(day, "别名]]注入"), /显示文字/);
  assert.throws(() => buildInternalLinkMarkup({ ...section, headingId: "错误#标识" }), /小节标识/);
  for (const heading of ["标题|注入", "标题]]注入", "标题#注入", "标题\n注入"]) {
    assert.throws(() => buildInternalLinkMarkup({ ...section, heading }), /目标标题/);
  }
  assert.throws(() => buildInternalLinkMarkup({ ...day, date: "2026-02-30" }), /日期无效/);
});

test("duplicate section candidates link to the selected occurrence and old title links require a choice", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-duplicate-link-test-"));
  const oldRoot = process.env.LOG_ROOT;
  process.env.LOG_ROOT = root;
  t.after(async () => {
    if (oldRoot === undefined) delete process.env.LOG_ROOT; else process.env.LOG_ROOT = oldRoot;
    await fs.rm(root, { recursive: true, force: true });
  });
  const markdown = "## 2026-01-15\n\n### 1. 并发控制\n\n第一处内容。\n\n### 2. 并发控制\n\n第二处内容。";
  await fs.writeFile(path.join(root, "2026-01_学习日志.md"), markdown);
  const candidates = (await searchInternalLinkCandidates("并发控制")).filter(row => row.kind === "heading");
  assert.deepEqual(candidates.map(row => row.headingId), ["1-并发控制", "2-并发控制"]);
  assert.deepEqual(candidates.map(row => row.preview), ["第一处内容。", "第二处内容。"]);
  assert.deepEqual(candidates.map(row => buildInternalLinkMarkup(row)), [
    "[[2026-01-15#1-并发控制|并发控制]]", "[[2026-01-15#2-并发控制|并发控制]]"
  ]);
  const headings = buildMarkdownOutline(markdown);
  assert.equal(findInternalLinkHeading(headings, candidates[1].headingId), headings[1]);
  assert.deepEqual(internalLinkHeadings(headings, "并发控制"), headings);
});

test("link search reads only explicit synthetic source files, ranks targets and never mutates sources", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-links-test-"));
  const oldRoot = process.env.LOG_ROOT;
  process.env.LOG_ROOT = root;
  t.after(async () => {
    if (oldRoot === undefined) delete process.env.LOG_ROOT; else process.env.LOG_ROOT = oldRoot;
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("workbench-links-test-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  assert.deepEqual(await searchInternalLinkCandidates(""), []);
  const sources = {
    "2025_学习日志.md": "## 2025-12-31\n\n### 1. 年度样本\n\n只用于合成测试。\n",
    "2026-01_学习日志.md": [
      "## 2026-01-15", "", "### 1. **并发控制**", "", "事务回滚和 AtomicUpdate。", "",
      "```md", "## 2026-01-16", "### 2. 围栏伪标题", "```", "",
      "> ### 3. 引用伪标题", "", "- 列表", "  ### 4. 列表伪标题", "",
      "### 无编号小节", "", "无编号正文样本。", "",
      "### 5. 不支持|目标", "", "这段不应该进入上一小节预览。", "",
      "---", "", "## 2026-01-17", "", "### 1. 并发控制实践", "", "另一天的例子。", ""
    ].join("\n")
  };
  for (const [name, content] of Object.entries(sources)) await fs.writeFile(path.join(root, name), content);
  await fs.writeFile(path.join(root, "ignored.md"), "## 2026-01-18\n\n### 1. 非源文件");
  await fs.mkdir(path.join(root, "随记"));
  await fs.writeFile(path.join(root, "随记", "2026-01_学习日志.md"), "## 2026-01-19\n\n### 1. 随记不属于日块目标");

  const all = await searchInternalLinkCandidates("");
  assert.deepEqual(all.filter(row => row.kind === "day").map(row => row.date), ["2026-01-17", "2026-01-15", "2025-12-31"]);
  assert.deepEqual(all.filter(row => row.kind === "heading").map(row => row.heading), ["并发控制实践", "并发控制", "无编号小节", "年度样本"]);
  assert.equal((await searchInternalLinkCandidates("2026-01-15"))[0].kind, "day");
  assert.equal((await searchInternalLinkCandidates("并发控制"))[0].heading, "并发控制");
  const body = await searchInternalLinkCandidates("atomicupdate");
  assert.equal(body[0].heading, "并发控制");
  assert.ok(body.some(row => row.kind === "day"));
  assert.equal((await searchInternalLinkCandidates("无编号正文"))[0].heading, "无编号小节");
  assert.deepEqual(await searchInternalLinkCandidates("肯定不存在的样本词"), []);
  assert.equal((await searchInternalLinkCandidates("", 1)).length, 1);
  assert.equal((await searchInternalLinkCandidates("", Number.NaN)).length, all.length);
  assert.ok(all.every(row => row.preview.length <= 180));
  assert.ok(!all.find(row => row.heading === "无编号小节").preview.includes("上一小节预览"));
  for (const [name, content] of Object.entries(sources)) assert.equal(await fs.readFile(path.join(root, name), "utf8"), content);

  await fs.writeFile(path.join(root, "2026_学习日志.md"), "## 2026-01-15\n\n重复日期");
  await assert.rejects(searchInternalLinkCandidates(""), /重复日期/);
});

test("link search groups recent targets and applies date, heading, case and offset filters", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-link-filters-test-"));
  const previous = process.env.LOG_ROOT;
  process.env.LOG_ROOT = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.LOG_ROOT; else process.env.LOG_ROOT = previous;
    await fs.rm(root, { recursive: true, force: true });
  });
  const content = "## 2024-04-03\n\n### Alpha 小节\n\n正文中有 Needle 和 bodyOnly。\n\n### 第二小节\n\n普通正文。\n\n---\n\n## 2024-04-02\n\n### 短标题\n\n正文中有 needle。\n";
  await fs.writeFile(path.join(root, "2024-04_学习日志.md"), content);
  const recent = await searchInternalLinkCandidates("");
  assert.deepEqual(recent.map(({ kind, date }) => [kind, date]), [
    ["day", "2024-04-03"], ["heading", "2024-04-03"], ["heading", "2024-04-03"],
    ["day", "2024-04-02"], ["heading", "2024-04-02"]
  ]);
  const pages = [];
  for (let offset = 0; offset < recent.length; offset += 2) pages.push(...await searchInternalLinkCandidates("", 2, { offset }));
  assert.deepEqual(pages, recent);
  assert.deepEqual(await searchInternalLinkCandidates("", 2, { offset: recent.length }), []);
  assert.deepEqual((await searchInternalLinkCandidates("", 40, { date: "2024-04-02" })).map(item => item.kind), ["day", "heading"]);
  assert.equal((await searchInternalLinkCandidates("bodyOnly", 40, { date: "2024-04-02" })).length, 0);
  assert.ok((await searchInternalLinkCandidates("bodyOnly")).some(item => item.kind === "heading"));
  assert.equal((await searchInternalLinkCandidates("bodyOnly", 40, { headingsOnly: true })).length, 0);
  assert.equal((await searchInternalLinkCandidates("alpha", 40, { headingsOnly: true })).length, 1);
  assert.equal((await searchInternalLinkCandidates("alpha", 40, { headingsOnly: true, ignoreCase: false })).length, 0);
  assert.equal((await searchInternalLinkCandidates("Alpha", 40, { headingsOnly: true, ignoreCase: false })).length, 1);
  assert.ok((await searchInternalLinkCandidates("needle", 40, { ignoreCase: false })).every(item => item.date === "2024-04-02"));
  assert.equal((await searchInternalLinkCandidates("", 40, { headingsOnly: true })).length, 3);
  await assert.rejects(searchInternalLinkCandidates("", 40, { date: "2024-02-30" }), /日期无效/);
  assert.equal(await fs.readFile(path.join(root, "2024-04_学习日志.md"), "utf8"), content);
});

test("real GET route authenticates cookie and Bearer, rejects long queries, and sanitizes source failures", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "workbench-link-route-test-"));
  const previous = process.env.LOG_ROOT;
  process.env.LOG_ROOT = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.LOG_ROOT; else process.env.LOG_ROOT = previous;
    assert.equal(path.dirname(root), path.resolve(os.tmpdir()));
    assert.ok(path.basename(root).startsWith("workbench-link-route-test-"));
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.writeFile(path.join(root, "2026-01_学习日志.md"), "## 2026-01-15\n\n### 1. 合成目标\n\n测试正文");
  const secret = crypto.randomBytes(48).toString("hex");
  const warnings = [];
  async function load(relative, dependencies) {
    const source = await fs.readFile(new URL(relative, import.meta.url), "utf8");
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
    const module = { exports: {} };
    runInNewContext(code, { process: { env: {} }, exports: module.exports, Buffer, Error, performance, console: { warn: value => warnings.push(value) }, require(name) {
      if (name === "next/server") return { NextRequest, NextResponse };
      if (name === "node:crypto") return crypto;
      if (name in dependencies) return dependencies[name];
      if (name === "./server-diagnostics") return { recordServerDiagnostic: () => {} };
      throw new Error(`Unexpected dependency: ${name}`);
    } });
    return module.exports;
  }
  const auth = await load("../lib/auth.ts", { "@/lib/config": {
    getSessionSecret: () => secret,
    getAppPassword: () => assert.fail("search must not read owner password"),
    getCookieSecure: () => false
  } });
  const readResponse = await load("../lib/log-read-response.ts", {});
  let calls = 0;
  const route = await load("../app/api/links/route.ts", {
    "@/lib/auth": auth,
    "@/lib/log-read-response": readResponse,
    "@/lib/internal-link-search": { verifyInternalLinkTarget, searchInternalLinkCandidates: (...args) => { calls++; return searchInternalLinkCandidates(...args); } },
    "@/lib/study-date": { isValidLogDate: value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value }
  });
  const request = (query = "", headers = {}, params = {}) => {
    const search = new URLSearchParams({ query, ...params });
    return new NextRequest(`http://localhost/study-log/api/links?${search}`, { headers });
  };
  for (const headers of [{}, { authorization: "Bearer invalid" }, { cookie: "study_log_session=invalid" }]) {
    const response = await route.GET(request("合成", headers));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  }
  assert.equal(calls, 0);
  const cookie = { cookie: `study_log_session=${auth.createSessionToken()}` };
  const bearer = { authorization: `Bearer ${auth.createAppToken().token}` };
  for (const headers of [cookie, bearer]) {
    const response = await route.GET(request("合成目标", headers));
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.results[0].heading, "合成目标");
    assert.equal(body.hasMore, false);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.match(response.headers.get("server-timing"), /^log_read;dur=\d+/);
  }
  const editor = await route.GET(request("合成", bearer, { editor: "1" }));
  const [target] = (await editor.json()).results;
  assert.equal(target.sectionIndex, 0);
  const verify = { date: target.date, verify: target.targetVersion };
  assert.equal((await route.GET(request("", {}, verify))).status, 401);
  assert.equal((await route.GET(request("", cookie, { verify: "bad" }))).status, 400);
  const checked = await route.GET(request("", cookie, verify));
  assert.equal(checked.headers.get("cache-control"), "no-store");
  assert.deepEqual(await checked.json(), { valid: true });
  const stale = await route.GET(request("", bearer, { ...verify, date: "2026-01-14" }));
  assert.deepEqual(await stale.json(), { valid: false });
  // A web cookie token is not an app token and vice versa.
  assert.equal((await route.GET(request("", { authorization: `Bearer ${auth.createSessionToken()}` }))).status, 401);
  assert.equal((await route.GET(request("", { cookie: `study_log_session=${auth.createAppToken().token}` }))).status, 401);
  const beforeInvalid = calls;
  const invalid = await route.GET(request("字".repeat(501), cookie));
  assert.equal(invalid.status, 400);
  assert.equal(calls, beforeInvalid);
  assert.match((await invalid.json()).error, /500/);
  for (const offset of ["-1", "1.5", "NaN"]) assert.equal((await route.GET(request("", cookie, { offset }))).status, 400);
  assert.equal((await route.GET(request("", cookie, { date: "2024-02-30" }))).status, 400);
  const firstPage = await route.GET(request("", cookie, { limit: "1" }));
  assert.equal(firstPage.status, 200);
  const firstPageBody = await firstPage.json();
  assert.equal(firstPageBody.results.length, 1);
  assert.equal(firstPageBody.results[0].kind, "day");
  assert.equal(firstPageBody.hasMore, true);
  process.env.LOG_ROOT = path.join(root, "missing-synthetic-directory");
  const failed = await route.GET(request("", cookie));
  assert.equal(failed.status, 500);
  const body = await failed.text();
  assert.ok(!body.includes(root)); assert.ok(!body.includes("ENOENT"));
  assert.equal(failed.headers.get("cache-control"), "no-store");
  assert.ok(warnings.length > 0);
});

test("editor uses the matching passage, limits context to the target and rechecks the saved day", async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "editor-target-"));
  const previous = process.env.LOG_ROOT;
  process.env.LOG_ROOT = root;
  t.after(async () => {
    if (previous === undefined) delete process.env.LOG_ROOT; else process.env.LOG_ROOT = previous;
    await fs.rm(root, { recursive: true, force: true });
  });
  const file = path.join(root, "2024-04_学习日志.md");
  const source = [
    "## 2024-04-02", "", "### 1. 一级目标", "", "前言".repeat(130), "", "#### 细节", "",
    "相邻说明", "", "本段包含 E_Xact_token，请核对。", "", "补充说明", "",
    "### 2. 另一节", "", "不能串节", "", "~~~", "hidden_token", "前文".repeat(130) + "Vec<Element> sample", "~~~", "",
    "### 同名", "", "重复甲", "", "### 同名", "", "重复乙", "", "### 不支持|标题", "", "末节",
    "", "### 有]右括号", "", "也不能插入", "", "### 跨行关键词", "", "标题下的首句。",
    "不相关前文。".repeat(75) + "这里才有跨行关键词。" + "不相关后文。".repeat(75),
    "", "### 3. 有序", "", "序号甲", "", "### 4. 有序", "", "序号乙",
    "", "---", "", "## 2024-04-03", "", "另一天"
  ].join("\n");
  await fs.writeFile(file, source);
  const search = (query, extra = {}) => searchInternalLinkCandidates(query, 40, { editor: true, ...extra });
  const [section, day] = await search("e_xact_token");
  assert.equal(section.heading, "一级目标");
  assert.equal(section.sectionIndex, 0);
  assert.match(section.preview, /E_Xact_token/);
  assert.match(section.context, /相邻说明.*E_Xact_token.*补充说明/s);
  assert.doesNotMatch(section.context, /不能串节/);
  assert.equal(day.kind, "day");
  assert.match(day.preview, /E_Xact_token/);
  assert.equal(day.targetVersion, section.targetVersion);
  assert.deepEqual(await search("e_xact_token", { ignoreCase: false }), []);
  assert.deepEqual(await search("细节", { headingsOnly: true }), []);
  assert.equal((await search("hidden_token"))[0].heading, "另一节");
  const [code] = await search("Vec<Element>");
  assert.match(code.preview, /Vec<Element>/);
  assert.match(code.context, /Vec<Element>/);
  const duplicates = await search("同名");
  assert.deepEqual(duplicates.filter(row => row.kind === "heading").map(row => row.ambiguous), [true, true]);
  assert.notEqual(duplicates[0].sectionIndex, duplicates[1].sectionIndex);
  assert.throws(() => buildInternalLinkMarkup(duplicates[0]), /重复/);
  assert.ok(duplicates.some(row => row.kind === "day"));
  assert.equal((await search("末节"))[0].unsupported, true);
  assert.equal((await search("右括号"))[0].unsupported, true);
  assert.throws(() => buildInternalLinkMarkup(day, "含]右括号"), /显示文字/);
  const [late] = await search("跨行关键词");
  assert.match(late.preview, /这里才有跨行关键词/);
  assert.match(late.context, /这里才有跨行关键词/);
  assert.doesNotMatch(late.context, /序号甲/);
  assert.ok(late.context.length < 400);
  const [numbered] = await search("序号甲");
  assert.equal(buildInternalLinkMarkup(numbered), "[[2024-04-02#3-有序|有序]]");
  assert.ok((await searchInternalLinkCandidates("重复甲")).every(row => row.kind === "day"));
  assert.equal(await verifyInternalLinkTarget(section.date, section.targetVersion), true);
  await fs.writeFile(file, source.replace("另一天", "邻日内容有变化"));
  assert.equal(await verifyInternalLinkTarget(section.date, section.targetVersion), true);
  await fs.writeFile(file, source.replace("相邻说明", "替代说明"));
  assert.equal(await verifyInternalLinkTarget(section.date, section.targetVersion), false);
  await fs.writeFile(file, "## 2024-04-03\n\n仅余另一天");
  assert.equal(await verifyInternalLinkTarget(section.date, section.targetVersion), false);
});
