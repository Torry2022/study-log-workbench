import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { createAgentModel, supplementEvidence } from "../lib/rag-agent.ts";
import { NO_LOG_EVIDENCE } from "../lib/rag-answer.ts";
import { EvidenceRun } from "../lib/rag-evidence.ts";

const first = { point: "计划", sourceId: "S1", quote: "准备试用" };
const second = { point: "进度", sourceId: "S2", quote: "已经完成" };
const config = { baseUrl: "https://example.test/chat", apiKey: "synthetic", model: "mock-tools" };

const hash = text => createHash("sha256").update(text).digest("hex");

async function reply(answer, evidence, mode = "logs_only", includeDay = false) {
  const run = new EvidenceRun(new AbortController().signal);
  const day = "## 2026-08-01\n\n### 进度\n\n准备试用，尚未开始。\n\n### 环境\n\n准备测试环境。";
  run.add(["准备试用，尚未开始。", "已经完成。"].map((content, index) => ({
    date: `2026-08-0${index + 1}`, fileName: "2026-08_学习日志.md", chunkId: `section-${index}`,
    heading: "进度", headingIndex: 0, content, contentHash: hash(content), dayContentHash: index ? undefined : hash(day)
  })));
  if (includeDay) run.add([{ date: "2026-08-01", fileName: "2026-08_学习日志.md", chunkId: "2026-08-01:range:0",
    heading: null, headingIndex: null, content: day, contentHash: hash(day), dayContentHash: hash(day) }]);
  let requests = 0;
  const model = createAgentModel(config, async () => {
    requests++;
    const call = { index: 0, id: "reply", type: "function", function: { name: "reply", arguments: JSON.stringify({ answer, evidence }) } };
    const packet = (delta, finish_reason) => `data: ${JSON.stringify({ choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    return new Response(packet({ tool_calls: [call] }, null) + packet({}, "tool_calls") + "data: [DONE]\n\n",
      { headers: { "content-type": "text/event-stream" } });
  });
  try {
    const result = await supplementEvidence("试用进度如何？", { strategy: "relevance" }, run, {}, model, () => {}, undefined, { mode, history: [] });
    assert.equal(result.kind, "answered");
    return result.answer;
  } finally {
    assert.equal(requests, 1);
    assert.equal(run.calls, 0);
  }
}

test("every cited source in a direct reply needs its own verified excerpt", async () => {
  for (const answer of ["已经完成[S2]。", "准备试用[S1]，后来已经完成[S2]。", "已经完成【S2】。", "S2 记载已经完成。"]) {
    await assert.rejects(reply(answer, [first]), { code: "AGENT_ANSWER_INVALID" }, answer);
  }
});

test("a verified excerpt cannot stand in for an absent citation", async () => {
  for (const answer of ["准备试用。", "准备试用。示例 `[S1]`", "准备试用。\n\n## 通用知识补充\n示例[S1]"]) {
    await assert.rejects(reply(answer, [first], "logs_and_general"), { code: "AGENT_ANSWER_INVALID" }, answer);
  }
  await assert.rejects(reply("准备试用。", [first]), { code: "AGENT_ANSWER_INVALID" });
});

test("a superseded excerpt and its complete day resolve to the same visible citation", async () => {
  const answer = "准备试用[S3]。";
  assert.equal(await reply("准备试用[S1]。", [{ ...first, sourceId: "S3" }], "logs_only", true), answer);
  assert.equal(await reply(answer, [first], "logs_only", true), answer);
});

test("direct replies allow repeated excerpts, protected code, and separate general knowledge", async () => {
  const progress = "准备试用[S1]，尚未开始[S1]。后来已经完成[S2]。";
  assert.equal(await reply(progress, [first, { ...first, quote: "尚未开始" }, second]), progress);
  const labels = "S1 记载准备试用，后来已经完成【S2】。";
  assert.equal(await reply(labels, [first, second]), labels);
  const code = "准备试用[S1]。示例 `[S2]`。\n\n```js\nitems[S99]\n```";
  assert.equal(await reply(code, [first]), code);
  const general = "## 通用知识补充\n试用通常需要先准备环境。";
  for (const prefix of ["", NO_LOG_EVIDENCE, "准备试用[S1]。"]) {
    const answer = [prefix, general].filter(Boolean).join("\n\n");
    assert.equal(await reply(answer, prefix.includes("[S1]") ? [first] : [], "logs_and_general"), answer);
  }
  assert.equal(await reply(NO_LOG_EVIDENCE, []), NO_LOG_EVIDENCE);
});
