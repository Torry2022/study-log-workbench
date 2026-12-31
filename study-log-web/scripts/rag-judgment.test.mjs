import test from "node:test";
import assert from "node:assert/strict";
import { buildRagMessages, normalizeRagAnswer } from "../lib/rag-answer.ts";

const first = { sourceId: "S7", date: "2025-03-12", heading: "交流会", headingIndex: 1,
  excerpt: "上午讨论了不同做法。", content: "上午讨论了不同做法。\n" + "示例段落。".repeat(90) + "仅在小批量试验中有效，尚未部署。" };
const second = { sourceId: "S3", date: "2025-03-13", heading: "验证记录", headingIndex: 0,
  excerpt: "决定暂缓。", content: "决定暂缓。" };
const result = (text, evidence = [first, second]) =>
  normalizeRagAnswer(text, [first, second], "logs_and_general", evidence);

test("judgment distinguishes topic, version and strength of evidence", () => {
  const system = buildRagMessages("上次写过吗", [], [first])[0].content;
  for (const word of ["专节", "提及", "当时版本", "适用条件", "截止", "逐字"]) assert.ok(system.includes(word), word);
});

test("explicit quotes are checked against the cited material, not another hit or preview", () => {
  const right = result("效果有限，原文“仅在小批量试验中有效”［日志 S7（2025-03-12）］。");
  assert.equal(right.groundingWarning, undefined);
  assert.ok(right.citations[0].excerpt.includes("仅在小批量试验中有效"));
  assert.ok(first.content.includes(right.citations[0].excerpt));
  assert.equal(first.excerpt, "上午讨论了不同做法。");
  assert.match(result("原话是“已经部署”[S7]").groundingWarning, /引文/);
  const rejected = result("原文“决定暂缓。”[S88][S3]");
  assert.match(rejected.groundingWarning, /引文/);
  assert.doesNotMatch(rejected.answer, /原文|S88/);
  const wrong = result("原文“仅在小批量试验中有效”[S3]。另有试验 [S7]。");
  assert.match(wrong.groundingWarning, /引文/);
  assert.doesNotMatch(wrong.answer, /原文“仅在/);
  assert.match(wrong.answer, /另有试验 \[S7\]/);
  assert.match(result("原文“决定暂缓。”[S3]", [first]).groundingWarning, /引文/);
  assert.match(result("原文“仅在小批量试验中有效”[S7]", [{...first, content:"仅在小批量\n[…]\n试验中有效"}]).groundingWarning, /引文/);
});

test("code, links, topic names and general background are not source quotations", () => {
  const text = "示例 " + String.fromCharCode(96) + "原文“假设”[S7]" + String.fromCharCode(96) +
    " 与 [原文“假设”[S7]](/demo)。\n“演示”[S3]。\n## 通用知识补充\n原文“示意”[S7]";
  const x = result(text);
  assert.doesNotMatch(x.groundingWarning || "", /引文/);
  assert.deepEqual(x.citations.map(s => s.sourceId), ["S3"]);
  assert.match(x.answer, /假设/);
});

test("flag an attributed day out of step with its source, not a fenced code sample", () => {
  assert.match(result("2025年3月15日 决定暂缓 [S3]").groundingWarning, /日期/);
  assert.equal(result("3月13日 决定暂缓 [S3]").groundingWarning, undefined);
  assert.equal(result("~~~\n2025-03-15 [S3]\n~~~\n记录 [S3]").groundingWarning, undefined);
});

test("a mention, date, quoted example or fenced heading does not establish a section", () => {
  const day = { ...first, heading: null, content: "## 2025-03-12\n正文提到演示\n> ### 演示\n~~~\n### 演示\n~~~\n### 1. 交流会" };
  for (const name of ["2025-03-12", "演示"]) {
    const x = result("专节“" + name + "”[S7]", [day]);
    assert.match(x.groundingWarning, /小节/);
    assert.doesNotMatch(x.answer, /专节/);
  }
  const cropped = { ...first, truncated: true, content: "### 示例\n~~~" };
  assert.match(result("专节“示例”[S7]", [cropped]).groundingWarning, /小节/);
  assert.match(result("专节“示例”[S7]", [{ ...cropped, heading: null, truncated: false, chunkId: "2025-03-12:range:23" }]).groundingWarning, /小节/);
  assert.equal(result("专节“交流会”[S7]", [day]).groundingWarning, undefined);
  assert.equal(result("专节“交流会”[S7]").groundingWarning, undefined);
  assert.equal(result("只在正文提及“演示”[S7]", [day]).groundingWarning, undefined);
});

test("preserve dotted section numbers and ignore example supplement headings", () => {
  const ex = { ...first, heading: "1.1 记录" };
  assert.match(result("专节“2.1 记录”[S7]", [ex]).groundingWarning, /小节/);
  const sample = "~~~\n## 通用知识补充\n~~~\n原文“决定暂缓。”[S3]\n## 通用知识补充\n说明[S7]";
  assert.deepEqual(result(sample).citations.map(item => item.sourceId), ["S3"]);
});

test("unqualified section absence needs a complete read, not merely an intact search hit", () => {
  const claim = "在工具列表中提到构建器，并没有单独设立小节 [S7]。";
  const check = (text, coverage = "search") => normalizeRagAnswer(text, [first], "logs_and_general", [first], coverage);
  for (const status of ["search", "partial"]) {
    assert.match(check(claim, status).groundingWarning, /专节/);
    assert.match(check("工具没有独立的小节[S7]。", status).groundingWarning, /专节/);
    assert.match(check("这项工具并未单列小节[S7]。", status).groundingWarning, /专节/);
  }
  assert.equal(check(claim, "complete").groundingWarning, undefined);
  for (const text of ["本次只找到正文，未查到专节 [S7]。", "没有部署 [S7]。", "不能说没有单独的小节[S7]。",
    "有没有独立的小节？仅知道正文有记录[S7]。", "文章名“没有单独的小节”[S7]。", "示例 " + String.fromCharCode(96) + claim + String.fromCharCode(96),
    "提及工具[S7]。\n## 通用知识补充\n没有单独的小节。"]) {
    assert.doesNotMatch(check(text).groundingWarning || "", /专节/);
  }
});
