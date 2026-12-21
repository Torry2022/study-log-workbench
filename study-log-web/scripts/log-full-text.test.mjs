import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { deleteDay, getDay, listMonths, saveDay } from "../lib/log-store.ts";
import { randomUUID } from "node:crypto";
import { withWorkspace } from "../lib/config.ts";
import { searchLogs } from "../lib/log-search.ts";
import { listDayBackups, previewDayBackup, restoreDayBackup } from "../lib/day-backup-store.ts";

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "log-search-"));
  const data = path.join(root, "data"), index = path.join(root, "index");
  await fs.mkdir(data);
  const settings = { LOG_ROOT: data, INDEX_ROOT: index, BACKUP_ROOT: path.join(root, "backups") };
  const previous = { ...process.env };
  Object.assign(process.env, settings);
  t.after(async () => {
    for (const key of Object.keys(settings)) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
    await fs.rm(root, { recursive: true, force: true });
  });
  return { root, data, index };
}

async function database(index) {
  const files = (await fs.readdir(index, { recursive: true })).filter(file => file.endsWith(".sqlite"));
  assert.equal(files.length, 1);
  return path.join(index, files[0]);
}

function trackReads(t) {
  const reads = [];
  const read = fs.readFile;
  t.mock.method(fs, "readFile", (file, ...args) => {
    if (String(file).endsWith("_学习日志.md")) reads.push(path.basename(file));
    return read(file, ...args);
  });
  return reads;
}

const dates = async (term, options) => (await searchLogs(term, options)).map(hit => hit.date);

test("indexed search agrees with a scan on literal lines, short terms, code, H3 and case", async t => {
  const { data, index } = await fixture(t);
  const example = [
    "## 2024-04-05", "", "### 1. 中文说明 **C++**", "",
    "C++ 100% a_b 'quoted' [test] 🙂 @ #", "FooBar PRIVATE_TOKEN42", "ΟΣ ΣΑ İ Ñ",
    "~~~md", "### 2. 示例标题", "~~~", "", ...Array(9).fill("重复单行"), "",
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz", "", "---", "",
    "## 2024-04-03", "", "### 1. 另一个标题", "", "aaa bbb", ""
  ].join("\r\n");
  await fs.writeFile(path.join(data, "2024_学习日志.md"), example);
  await fs.writeFile(path.join(data, "2024-04_学习日志.md"), "## 2024-04-02\n\n### **中文**\n\nfoobar\n");
  const queries = ["中", "中文", "中 文", "  C++ ", "100%", "a_b", "'quoted'", "#", "🙂", "Σ", "ΟΣ", "i̇",
    "FooBar", "foobar", "标题", "示例标题", "重复", "###", "aab", "aa b", "a\nb", '" OR *', "\0",
    "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"];
  const requests = [ {}, { headingsOnly: true }, { ignoreCase: false } ].flatMap(options =>
    queries.map(q => [q, options]));
  delete process.env.INDEX_ROOT;
  const reference = [];
  for (const args of requests) reference.push(await searchLogs(...args));
  process.env.INDEX_ROOT = index;
  for (const [i, args] of requests.entries()) assert.deepEqual(await searchLogs(...args), reference[i], args[0]);
  assert.equal((await searchLogs("重复"))[0].matches.length, 5);
  assert.deepEqual(await dates("示例标题", { headingsOnly: true }), []);
  assert.deepEqual(await dates("aab"), []); // both pairs occur, but not the literal
  const contents = await fs.readFile(await database(index));
  assert.ok(!contents.includes("PRIVATE_TOKEN42"));
  assert.ok(!contents.includes("中文说明"));
});

test("a hit reads only its source and a miss reads none, including after repairs and file moves", async t => {
  const { data, index } = await fixture(t);
  const file = path.join(data, "2024-04_学习日志.md");
  const annual = path.join(data, "2024_学习日志.md");
  const source = "## 2024-04-01\n\n### 1. RareAlpha\n\nbody";
  await fs.writeFile(file, source);
  await fs.writeFile(path.join(data, "2023_学习日志.md"), "## 2023-01-02\n\nOther\n");
  await listMonths();
  const db = await database(index);
  const reads = trackReads(t);
  assert.deepEqual(await dates("unknown"), []);
  assert.deepEqual(reads, []);
  assert.deepEqual(await dates("RareAlpha"), ["2024-04-01"]);
  assert.deepEqual(reads, [path.basename(file)]);
  const stat = await fs.stat(file);
  await fs.writeFile(file, source.replace("RareAlpha", "RareBravo"));
  await fs.utimes(file, stat.atime, stat.mtime);
  assert.deepEqual(await dates("RareAlpha"), []);
  assert.deepEqual(await dates("RareBravo", { headingsOnly: true }), ["2024-04-01"]);
  await fs.rename(file, annual);
  assert.equal((await searchLogs("RareBravo"))[0].fileName, path.basename(annual));
  await fs.writeFile(file, source);
  await assert.rejects(searchLogs("unrelated"), /重复日期/);
  await fs.writeFile(file, "## 2024-05-01\n\nmisplaced");
  await assert.rejects(searchLogs("unrelated"), /年月不一致|不属于/);
  await fs.unlink(file);
  await fs.unlink(annual);
  assert.deepEqual(await dates("RareBravo"), []);
  await fs.unlink(db);
  assert.deepEqual(await dates("Other"), ["2023-01-02"]);
  await fs.writeFile(await database(index), "broken derived index");
  assert.deepEqual(await dates("Other"), ["2023-01-02"]);
  reads.length = 0;
  assert.deepEqual(await dates("unknown"), []);
  assert.deepEqual(reads, []);
});

test("save, conflict, history restore and delete refresh only the committed source", async t => {
  const { data, index } = await fixture(t);
  const date = "2024-03-15";
  await fs.writeFile(path.join(data, "2024-02_学习日志.md"), "## 2024-02-01\n\nUnrelated");
  await listMonths();
  const db = await database(index);
  const reads = trackReads(t);
  const first = await saveDay({ date, content: "OriginalWord", baseVersion: null });
  assert.deepEqual(await dates("OriginalWord"), [date]);
  await saveDay({ date, content: "ChangedWord", baseVersion: first.version, mode: "replace" });
  await assert.rejects(saveDay({ date, content: "Rejected", baseVersion: first.version, mode: "replace" }));
  assert.deepEqual(await dates("OriginalWord"), []);
  assert.deepEqual(await dates("ChangedWord"), [date]);
  assert.deepEqual(await dates("Rejected"), []);
  const { id } = (await listDayBackups(date)).write[0];
  const { currentVersion, backupVersion } = await previewDayBackup(date, "write", id);
  await restoreDayBackup({ date, kind: "write", id, baseVersion: currentVersion, backupVersion });
  assert.deepEqual(await dates("ChangedWord"), []);
  assert.deepEqual(await dates("OriginalWord"), [date]);
  await deleteDay({ date, baseVersion: (await getDay(date)).version });
  const connection = new DatabaseSync(db, { readOnly: true });
  try {
    assert.equal(connection.prepare("SELECT COUNT(*) AS n FROM days WHERE date=?").get(date).n, 0);
  } finally { connection.close(); }
  assert.deepEqual(await dates("OriginalWord"), []);
  assert.ok(!reads.includes("2024-02_学习日志.md"));
});

test("linked or unavailable index locations never redirect writes or make source saves fail", async t => {
  const { root, index } = await fixture(t);
  const date = "2024-03-05";
  const other = path.join(root, "other");
  await fs.mkdir(other);
  await fs.symlink(other, index, process.platform === "win32" ? "junction" : "dir");
  const first = await saveDay({ date, baseVersion: null, content: "OriginalWord" });
  assert.deepEqual(await dates("OriginalWord"), [date]);
  assert.deepEqual(await fs.readdir(other), []);
  await fs.unlink(index);
  await listMonths();
  const file = await database(index);
  await fs.unlink(file);
  const target = path.join(other, "keep");
  await fs.writeFile(target, "do not overwrite");
  await fs.link(target, file);
  await saveDay({ date, baseVersion: first.version, content: "NewWord", mode: "replace" });
  assert.deepEqual(await dates("NewWord"), [date]);
  assert.deepEqual(await dates("OriginalWord"), []);
  assert.equal(await fs.readFile(target, "utf8"), "do not overwrite");
});

test("concurrent hosted workspaces isolate files, postings and updates for the same date", async t => {
  const { data, index } = await fixture(t);
  const ids = Array.from({ length: 4 }, () => randomUUID());
  const date = "2024-01-01";
  await Promise.all(ids.map(id => withWorkspace(id, async () => {
    await fs.mkdir(path.join(data, id));
    await saveDay({ date, content: id, baseVersion: null });
    await listMonths();
    await database(path.join(index, id));
  })));
  await Promise.all(ids.map(id => withWorkspace(id, async () => {
    for (const word of ids) assert.deepEqual(await dates(word), id === word ? [date] : []);
  })));
  await withWorkspace(ids[0], async () => deleteDay({ date, baseVersion: (await getDay(date)).version }));
  for (const id of ids) assert.deepEqual(await withWorkspace(id, () => dates(id)), id === ids[0] ? [] : [date]);
});

test("lost postings and a locked database cannot hide a committed edit", async t => {
  const { index } = await fixture(t);
  const date = "2024-02-14";
  await saveDay({ date: "2024-01-01", content: "Unaffected", baseVersion: null });
  const first = await saveDay({ date, content: "FindThisTerm", baseVersion: null });
  await listMonths();
  const file = await database(index);
  const db = new DatabaseSync(file);
  try { db.prepare("DELETE FROM postings WHERE rowid IN (SELECT id FROM days WHERE date=?)").run(date); }
  finally { db.close(); }
  assert.deepEqual(await dates("FindThisTerm"), [date]);

  assert.deepEqual(await dates("Unaffected"), ["2024-01-01"]);
  const locked = new DatabaseSync(file);
  try {
    locked.exec("BEGIN EXCLUSIVE");
    await saveDay({ date, content: "UpdatedTerm", mode: "replace", baseVersion: first.version });
    assert.deepEqual(await dates("FindThisTerm"), []);
    assert.deepEqual(await dates("UpdatedTerm"), [date]);
  } finally {
    locked.exec("ROLLBACK");
    locked.close();
  }
  assert.deepEqual(await dates("UpdatedTerm"), [date]);
  const reads = trackReads(t);
  assert.deepEqual(await dates("FindThisTerm"), []);
  assert.deepEqual(reads, []);
});
