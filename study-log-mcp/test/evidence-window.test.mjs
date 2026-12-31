import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { KeywordRetriever } from "../src/retrieval.mjs";

const source = body => [{ date: "2026-05-02", month: "2026-05", fileName: "2026-05_学习日志.md", content: "## 2026-05-02\n" + body }];
const retrieve = (body, input, options = {}) => new KeywordRetriever()
  .retrieveContexts(source(body), input, { maxChars: 1000, ...options });

test("quoted code at a remote body position survives both content and excerpt budgets", async () => {
  const body = "前置段落。\n".repeat(2800) + "\n```ts\nconst trial_id = 73;\n```\n仅限内网环境。\n" + "后文。".repeat(500);
  const { contexts, context } = await retrieve("### 接入\n" + body, "精确查找", { matchMode: "literal", literalQuery: "trial_id = 73" });
  assert.equal(contexts.length, 1);
  const hit = contexts[0];
  assert.ok(hit.truncated && context.truncated);
  assert.ok(hit.content.length <= 1000 && hit.excerpt.length <= 700);
  assert.ok(hit.content.includes(hit.excerpt));
  assert.ok(hit.excerpt.includes("const trial_id = 73;") && hit.excerpt.includes("仅限内网环境"));
  assert.equal(hit.contentHash, createHash("sha256").update(body).digest("hex"));
});

test("literal search joins original offsets across chunk boundaries and preserves normalized matches", async () => {
  const body = "㍿".repeat(2450) + "X".repeat(2140) + "Ｓａｍｐｌｅ".repeat(40) + "已完成。";
  const result = await retrieve(body, "Sample".repeat(40), { matchMode: "literal" });
  const [hit] = result.contexts;
  assert.equal(hit.heading, null);
  assert.equal(hit.headingIndex, null);
  assert.ok(hit.excerpt.includes("Ｓａｍｐｌｅ".repeat(40)));
  assert.ok(body.includes(hit.content) && hit.content.includes(hit.excerpt));
});

test("header hits remain distinct from ordinary text and a near miss is never literal", async () => {
  const text = "原句在前言。\n### 合成标题\n另一段原句。";
  assert.equal((await retrieve(text, "合成标题", { matchMode: "literal" })).contexts[0].heading, "合成标题");
  const matches = await retrieve(text, "原句", { matchMode: "literal" });
  assert.deepEqual(matches.contexts.map(hit => hit.headingIndex), [null, 0]);
  const miss = await retrieve(text, "原句", { matchMode: "literal", literalQuery: "原句不存在" });
  assert.equal(miss.retrieval.mode, "literal");
  assert.deepEqual(miss.contexts, []);
});

test("keyword lookup and the excerpt share a window around the matched phrase", async () => {
  const text = "### 观测记录\n" + "常规记录。\n".repeat(320) + "橙色设备 CaseMarker 测试正常。";
  const [hit] = (await retrieve(text, "CaseMarker")).contexts;
  assert.ok(hit.content.includes("CaseMarker") && hit.excerpt.includes("CaseMarker"));
  assert.ok(hit.content.includes(hit.excerpt));
});

test("a question about several terms selects their shared passage over a repeated introduction", async () => {
  const { evidenceWindow } = await import("../src/evidence-window.mjs");
  const terms = ["Enterprise", "Delta", "限制条件", "重试"];
  const text = "Enterprise 概述。\n".repeat(100) + "Delta 遇到超时时的限制条件是只能重试两次。" + "尾声。".repeat(300);
  const hit = evidenceWindow(text, 900, "Enterprise 对 Delta 重试有哪些限制条件？", terms);
  assert.ok(hit.excerpt.includes("只能重试两次"));
  assert.ok(text.includes(hit.content) && hit.content.includes(hit.excerpt));
  assert.ok(evidenceWindow(text, 900, "Enterprise", terms, true).excerpt.startsWith("Enterprise"));
});
