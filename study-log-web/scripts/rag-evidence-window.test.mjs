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
