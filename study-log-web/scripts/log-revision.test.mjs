import test from "node:test";
import assert from "node:assert/strict";
import { baseOf, assessDay, recoveredBase, resumeRevision, checkWrite, LogReviewRequired } from "../lib/log-revision.ts";

function day(body, version = "v1", fileName = "2026_学习日志.md") {
  return { date: "2026-12-27", fileName, version: body === null ? null : version, exists: body !== null,
    content: "## 2026-12-27\r\n\r\n" + (body ?? "") };
}
const prior = day("    code\r\nx  \r\ny");
const base = baseOf(prior);
const original = day("    code\nx  \ny", "v2");

test("recovered basis keeps original spaces, code indentation and hard breaks", () => {
  assert.equal(assessDay(base, original), "unchanged");
  assert.equal(assessDay(base, day("code\nx  \ny")), "changed");
  assert.equal(assessDay(base, day("    code\nx\ny")), "changed");
  assert.equal(assessDay(base, day(null)), "deleted");
  assert.equal(assessDay(baseOf(day(null)), original), "created");
  assert.equal(assessDay(base, day(base.body, "v2", "elsewhere.md")), "moved");
  assert.equal(assessDay(recoveredBase({ baseVersion: "v1" }, original), original), "unknown");
  assert.equal(assessDay(recoveredBase({ baseVersion: null }, day(null)), day(null)), "unknown");
  assert.deepEqual(recoveredBase({ baseVersion: "v1" }, prior), base);
});

test("one conditional retry for an unchanged day, none for changed or unverifiable days", async () => {
  for (const [latest, reason] of [[original, "busy"], [day("six additions","v2"), "changed"],
    [day(null),"deleted"], [day(base.body,"v2","other.md"),"moved"], [null,"unavailable"]]) {
    const writes = [];
    await assert.rejects(checkWrite(prior.date, "edit", base, "v1", async version => {
      writes.push(version); return "conflict";
    }, async () => latest), e => e instanceof LogReviewRequired && e.reason === reason);
    assert.deepEqual(writes, reason === "busy" ? ["v1", "v2"] : ["v1"]);
  }
});

test("a dropped response is reconciled once, including a trailing newline", async () => {
  let n = 0;
  const actual = day("    edited", "v2");
  const latest = await checkWrite(prior.date, "    edited\n", base, "v1", async () => {
    n++; return "uncertain";
  }, async () => actual);
  assert.equal(latest, actual);
  assert.equal(n, 1);
  await assert.rejects(checkWrite(prior.date,"edit",base,"v1",async () => "uncertain",async () => original),
    { reason: "unavailable" });
});

test("legacy draft without evidence never writes, even if a deleted day would accept null", async () => {
  let n = 0;
  await assert.rejects(checkWrite(prior.date,"new",undefined,null,async () => { n++; return "conflict"; },async () => day(null)), { reason: "unknown" });
  assert.equal(n, 0);
});

test("a new date still requires absence, another writer's creation cannot be overwritten", async () => {
  const writes = [];
  await assert.rejects(checkWrite(prior.date,"one",baseOf(day(null)),null, async version => {
    writes.push(version); return "conflict";
  },async () => day("two")), { reason: "created" });
  assert.deepEqual(writes,[null]);
});

test("undo while waiting for a save survives a lost response and reopen", () => {
  const draft = { body: base.body, baseVersion: "v1", baseDay: base, submitted: "attempted" };
  const confirmed = day("attempted", "v2");
  assert.deepEqual(resumeRevision(draft, confirmed), { baseDay: baseOf(confirmed), baseVersion: "v2" });
  for (const other of [day(null), day("different", "v2"), day("attempted", "v2", "elsewhere.md")]) {
    assert.deepEqual(resumeRevision(draft, other), { baseDay: base, baseVersion: "v1" });
  }
});
