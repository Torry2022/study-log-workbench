import assert from "node:assert/strict";
import test from "node:test";
import { locateAnswer, precedingQuote } from "../lib/answer-location.ts";

test("a quoted occurrence stays with its own reference", () => {
  assert.equal(precedingQuote("原话是“没有启用” "), "没有启用");
  assert.equal(precedingQuote("原文“已启用”[S1] 后来改为“未启用”"), undefined);
  const body = "### 新标题\n没有启用。\n\n### 前文\n已经完成。";
  const { hit } = locateAnswer(body, "没有启用。", "没有启用");
  assert.equal(body.slice(hit.start, hit.end), "没有启用");
  assert.equal(locateAnswer(body, "没有启用。", "已经完成").reason, "changed");
  assert.equal(locateAnswer(body, undefined, "没有启用").reason, "missing");
});

test("lost qualifications and repeated words do not create an exact highlight", () => {
  assert.equal(locateAnswer("没有启用。", "已启用。", "启用").reason, "changed");
  assert.equal(locateAnswer("甲ABC乙ABC", "甲ABC", "ABC").reason, "ambiguous");
  assert.equal(locateAnswer("aaaa", "aaa").reason, "ambiguous");
  assert.equal(locateAnswer("a_b 和正文", "ab 和正文").reason, "changed");
  assert.equal(locateAnswer("甲\n[…]\n乙", "甲\n[…]\n乙").reason, "changed");
});

test("old plain excerpts map back across formatting without matching changed names", () => {
  const body = "### 标题\n🕐 **一段**\n新的 `log_id`。";
  const { hit } = locateAnswer(body, "🕐 一段 新的 log_id。", undefined, "2026-12-30");
  assert.equal(body.slice(hit.start,hit.end),body.slice(body.indexOf("🕐")));
  assert.equal(locateAnswer(body, "🕐 一段 新的 logid。").reason, "changed");
  assert.equal(locateAnswer(body, "## 2026-12-30\n### 标题\n🕐 **一段**", undefined, "2026-12-30").hit.start, 0);
});

test("plain labels in old excerpts are usable but changed saved links need review", () => {
  const body = "记录\n* [项目](v2) 有更新。";
  assert.ok(locateAnswer(body, "记录 项目 有更新。").hit);
  assert.equal(locateAnswer(body, "[项目](v1) 有更新。").reason, "changed");
  assert.equal(locateAnswer(body, "项目 有修改。").reason, "changed");
});
