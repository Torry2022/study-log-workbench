import { rangeExcerpt } from "../lib/rag-range-excerpt.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { KeywordRetriever } from "../../study-log-mcp/src/retrieval.mjs";
import { validateRetrievedContexts } from "../lib/mcp-client.ts";
import { EvidenceRun, collectRagEvidence } from "../lib/rag-evidence.ts";
import { compactEvidence } from "../lib/rag-evidence-summary.ts";

test("exact searches keep the original range and different hits of one source across budget reductions", async () => {
  const date = "2026-07-11";
  const body = "FirstMarker 开始测试。\n" + "无变化。".repeat(5000) + "\nLastMarker 暂未启用。";
  const blocks = [{ date, fileName: "2026-07_学习日志.md", month: "2026-07", content: "## " + date + "\n" + body }];
  const readers = {
    read: () => assert.fail("An exact lookup cannot be replaced with the whole day"),
    search: async (query, plan) => {
      assert.equal(plan.dateFrom, date);
      assert.equal(plan.dateTo, date);
      return validateRetrievedContexts(await new KeywordRetriever().retrieveContexts(blocks, query, plan));
    }
  };
  const run = new EvidenceRun(new AbortController().signal);
  for (const literalQuery of ["FirstMarker", "LastMarker"]) {
    await collectRagEvidence("查找", { strategy: "timeline_summary", dateFrom: date, dateTo: date,
      matchMode: "literal", literalQuery, maxChars: 1400 }, run, {}, readers);
  }
  assert.equal(run.contexts.length, 2);
  const [first, last] = run.modelContexts();
  assert.ok(first.content.includes("FirstMarker") && last.content.includes("LastMarker"));
  assert.equal(first.contentHash, createHash("sha256").update(body).digest("hex"));
  assert.equal(first.contentHash, last.contentHash);
  assert.equal(run.add([first, last]), 0);
  assert.equal(run.sourceChanged, false);
  const compact = new EvidenceRun(new AbortController().signal);
  compact.add([last]);
  await compactEvidence(compact, "查找", {}, {}, [], "logs_only", [], "x".repeat(29700), "LastMarker");
  assert.equal(compact.contexts.length, 1);
  assert.ok(compact.contexts[0].content.length <= 300);
  assert.ok(compact.contexts[0].content.includes("LastMarker 暂未启用"));
  assert.equal(compact.contexts[0].contentHash, last.contentHash);
});

test("a day read preserves conditions after the generic prefix without joining distant passages", () => {
  const question = "新接口和导出功能是否都已启用？";
  const condition = "导出功能已启用，新接口仍在试验，未对外开放。";
  for (const lead of ["说明".repeat(99), "新接口的背景。".repeat(280)]) {
    const text = lead + condition + "其他记录。".repeat(320);
    const excerpt = rangeExcerpt(text, question);
    assert.ok(excerpt.includes(condition));
    assert.ok(text.includes(excerpt));
    assert.ok(excerpt.length <= 700);
  }
  assert.equal(rangeExcerpt("只有一段。", question), "只有一段。");
});

test("a date range returns the relevant original excerpt while retaining the entire day", async () => {
  const date = "2026-09-04";
  const content = "## " + date + "\n" + "导出背景。".repeat(260) + "导出操作仅在确认校验通过后执行。";
  const contentHash = createHash("sha256").update(content).digest("hex");
  const run = new EvidenceRun(new AbortController().signal);
  await collectRagEvidence("导出操作有哪些校验要求？", { strategy: "timeline_summary", dateFrom: date, dateTo: date }, run, {}, {
    read: async () => ({ contexts: [{ date, contentHash, content, excerpt: content.slice(0, 200), chunkId: date + ":range:0", truncated: false }],
      coverage: { totalDays: 1, completedDates: [date], nextCursor: null, revision: "fixed" } })
  });
  assert.equal(run.contexts[0].content, content);
  assert.equal(run.contexts[0].contentHash, contentHash);
  assert.match(run.contexts[0].excerpt, /仅在确认校验通过后执行/);
  assert.equal(run.coverage[0].status, "complete");
});
