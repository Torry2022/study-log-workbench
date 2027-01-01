import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { createEditorDraftStore } from "./local-drafts.mjs";
import * as security from "../desktop/security.mjs";
import { DesktopManager } from "../desktop/manager.mjs";

async function fixture(t) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), "study-log-local-drafts-"));
  t.after(async () => {
    assert.equal(path.dirname(base), path.resolve(os.tmpdir()));
    assert.match(path.basename(base), /^study-log-local-drafts-/);
    await fs.rm(base, { recursive: true, force: true });
  });
  const drafts = path.join(base, "drafts");
  return { base, drafts, store: createEditorDraftStore(drafts, security) };
}

const draft = (scope) => ({
  scope, id: randomUUID(), updatedAt: Date.now(), kind: "log", target: "2026-12-27",
  label: "旧记录", baseVersion: null, body: "    编码示例  \n"
});

test("desktop restore creates a separate draft owner before opening the copy and keeps legacy drafts with the original", async t => {
  const { base, store } = await fixture(t);
  const root = path.join(base, "source"), copy = path.join(base, "copy");
  const manager = new DesktopManager({ packageRoot: path.join(base, "package") });
  await manager.select({ root, create: true, password: randomUUID() });
  const archive = path.join(base, "first.slarchive");
  const { instanceId } = await manager.backup(archive);
  const legacy = draft("instance:" + instanceId);
  await store.write("local", legacy);
  await manager.restore(archive, copy);
  const other = await store.localOwner(copy, root, assert.fail);
  assert.deepEqual(await store.list(other, legacy.scope), []);
  const owner = await store.localOwner(root, root, assert.fail);
  assert.deepEqual(await store.list(owner, legacy.scope), [legacy]);
  await store.write(other, { ...legacy, body: "第二份" });
  await store.remove(other, legacy.scope, legacy.id, legacy.updatedAt);
  assert.deepEqual(await store.list(owner, legacy.scope), [legacy]);
  const moved = path.join(base, "moved");
  await fs.rename(root, moved);
  assert.equal(await store.localOwner(moved, root, assert.fail), owner);
  const next = path.join(base, "again"), backup = path.join(base, "second.slarchive");
  assert.equal((await manager.backup(backup)).instanceId, instanceId);
  assert.equal((await manager.restore(backup, next)).instanceId, instanceId);
  const third = await store.localOwner(next, copy, assert.fail);
  assert.notEqual(other, third);
  assert.deepEqual(await store.list(third, legacy.scope), []);
});

test("an unknown old folder requires confirmation and a failed binding can be retried", async t => {
  const { base, store, drafts } = await fixture(t);
  const id = randomUUID(), entry = draft("instance:" + id);
  await store.write("local", entry);
  const libraries = ["other", "source", "another"].map(name => path.join(base, name));
  for (const library of libraries) {
    await fs.mkdir(path.join(library, "data"), { recursive: true });
    await fs.writeFile(path.join(library, "data/.instance.json"), JSON.stringify({ id }));
  }
  const [copy, original, another] = libraries;
  let asked = 0;
  const detached = await store.localOwner(copy, original, () => { asked++; return false; });
  assert.equal(asked, 1);
  assert.deepEqual(await store.list(detached, entry.scope), []);
  assert.equal(await store.localOwner(copy, copy, assert.fail), detached);
  const failing = createEditorDraftStore(drafts, { ...security, atomicPrivateFile(file, value) {
    if (path.basename(file) === ".library-id") throw Error("disk full");
    return security.atomicPrivateFile(file, value);
  } });
  await assert.rejects(failing.localOwner(original, copy, () => true), /disk full/);
  const owner = await store.localOwner(original, copy, () => true);
  assert.deepEqual(await store.list(owner, entry.scope), [entry]);
  assert.notEqual(await store.localOwner(another, another, assert.fail), owner);
});

test("draft revisions, servers, hosted workspaces and the original day stay separate", async t => {
  const { store } = await fixture(t);
  const origin = "https://one.test", scope = "hosted:" + randomUUID();
  const before = { ...draft(scope), baseDay: { file: "2026-12_学习日志.md", exists: true, body: "前文  \n" } };
  const after = { ...before, body: "新正文", submitted: before.body, updatedAt: before.updatedAt + 1 };
  await store.write(origin, before);
  await store.write(origin, after);
  await assert.rejects(store.write(origin, before), /版本已变化/);
  await assert.rejects(store.write(origin, { ...after, body: "别的内容" }), /版本已变化/);
  await assert.rejects(store.write(origin, { ...after, baseDay: { ...after.baseDay, body: [] } }), /格式/);
  await assert.rejects(store.write(origin, { ...after, submitted: false }), /格式/);
  await assert.rejects(store.write(origin, { ...after, submitted: "a".repeat(32 * 1024 * 1024 + 1) }), /格式/);
  await assert.rejects(store.remove(origin, scope, before.id), /版本/);
  await store.remove(origin, scope, before.id, before.updatedAt);
  assert.deepEqual(await store.list(origin, scope), [after]);
  assert.deepEqual(await store.list(origin, "hosted:" + randomUUID()), []);
  assert.deepEqual(await store.list("https://two.test", scope), []);
  assert.deepEqual(await store.list("local", scope), []);
  await store.remove(origin, scope, after.id, after.updatedAt);
  assert.deepEqual(await store.list(origin, scope), []);
});
