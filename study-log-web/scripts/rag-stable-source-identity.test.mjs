import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRagAnswer } from "../lib/rag-answer.ts";
const source = (sourceId, headingIndex) => ({ sourceId, date: "2024-01-01", heading: "合成来源", headingIndex });

test("normalization never reassigns an identity retained in literal code", () => {
  const sources = [source("S1", 0), source("S8", 7), source("S12", 11)];
  const answer = "`[S1]` 是原片段编号。另一来源[s8]，原片段[S1]；S12 是补读内容[S12]。";
  const result = normalizeRagAnswer(answer, sources);
  assert.equal(result.answer, answer.replace("[s8]", "[S8]"));
  assert.deepEqual(result.citations, [sources[1], sources[0], sources[2]]);
  assert.deepEqual(normalizeRagAnswer(result.answer, result.citations), result);
});

test("unused identities stay absent and unknown bracket labels are removed outside literals", () => {
  const sources = [source("S1", 0), source("S8", 7)];
  const answer = "事实[S8]，未知[S99]，`[S99]`，[链接](https://example.test/S1)。";
  const result = normalizeRagAnswer(answer, sources);
  assert.equal(result.answer, answer.replace("未知[S99]", "未知"));
  assert.deepEqual(result.citations, [sources[1]]);
  assert.equal(sources[1].sourceId, "S8");
});

test("orphaned citation markers cannot silently leave a confident short answer", () => {
  const sources = [source("S1", 0)];
  const unsupported = normalizeRagAnswer("工作已完成[S42]。", sources);
  assert.doesNotMatch(unsupported.answer, /工作已完成/);
  assert.ok(unsupported.groundingWarning);
  assert.deepEqual(unsupported.citations, []);
  assert.ok(normalizeRagAnswer("已登记[S1]。工作已完成[S42]。", sources).groundingWarning);
  assert.equal(normalizeRagAnswer("样例代码 `[S42]`", sources).groundingWarning, undefined);
  const extra = normalizeRagAnswer("## 通用知识补充\n示例[S1]。", sources, "logs_and_general");
  assert.deepEqual(extra.citations, []);
  assert.doesNotMatch(extra.answer, /S1/);
});

test("source annotations become clickable labels only for matching evidence outside literal Markdown", () => {
  const log = source("S3", 0);
  const claim = "本轮只回答笔记里记录的两个操作分别适用哪些情况。";
  const reference = "［日志 S3（2024-01-01）］";
  const literal = " `［S42］` [［S42］](https://example.test/S42)";
  const result = normalizeRagAnswer(claim + reference + "【s3】" + literal, [log]);
  assert.equal(result.answer, claim + "[S3][S3]" + literal);
  assert.deepEqual(result.citations, [log]);
  assert.equal(result.groundingWarning, undefined);
  assert.deepEqual(normalizeRagAnswer(result.answer, result.citations), result);
  for (const label of ["［日志 S3（2024-01-02）］", "［Wiki S3］", "【S23】"]) {
    const invalid = normalizeRagAnswer("已经实施" + label, [log]);
    assert.ok(invalid.groundingWarning);
    assert.deepEqual(invalid.citations, []);
  }
  const general = normalizeRagAnswer("## 通用知识补充\n" + reference, [log], "logs_and_general");
  assert.deepEqual(general.citations, []);
  assert.doesNotMatch(general.answer, /S3/);
});
