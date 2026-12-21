import { createHash } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getLogIndexRoot, getLogRoot } from "./config.ts";
import { sourceDigest, type DayRange } from "./log-index.ts";

interface Source { fileName: string; filePath: string }
interface Candidate { days: DayRange[]; content: string }
type Inspect = (file: Source, content: string) => readonly DayRange[];

// Match the original JS substring semantics, including one-character queries,
// punctuation and UTF-16. Only generated ASCII tokens enter the FTS parser.
function terms(value: string, keys: Set<number>, query = false) {
  for (let i = 0; i < value.length; i++) {
    const unit = value.charCodeAt(i);
    if (!query || value.length === 1) keys.add(unit);
    if (i) keys.add(65536 + value.charCodeAt(i - 1) * 65536 + unit);
    if (query && keys.size >= 32) break; // The full literal is checked against the original lines.
  }
}

function tokens(keys: Set<number>) {
  return Array.from(keys, key => "g" + key.toString(36)).join(" ");
}

function documentTerms(text: string) {
  const keys = new Set<number>();
  for (const line of text.split(/\r?\n/)) {
    terms(line, keys);
    const folded = line.toLowerCase();
    if (folded !== line) terms(folded, keys);
  }
  return tokens(keys);
}

function indexPath() {
  const root = getLogIndexRoot();
  if (!root) return;
  const source = getLogRoot();
  // A hosted target also has to stay outside the parent data and backup trees.
  for (const parent of [process.env.LOG_ROOT || source, process.env.BACKUP_ROOT, process.env.BACKUP_ARCHIVE_ROOT]) {
    if (!parent) continue;
    const relative = path.relative(parent.trim(), root);
    if (!path.isAbsolute(relative) && relative !== ".." && !relative.startsWith(".." + path.sep)) return;
  }
  const id = createHash("sha256").update(source).digest("hex");
  return path.join(root, "log-search", `v1-${id}.sqlite`);
}

function checkDirectory(directory: string, create: boolean) {
  let current = path.parse(directory).root;
  for (const part of directory.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!stat && create) {
      try { fs.mkdirSync(current, { mode: 0o700 }); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "EEXIST" || !fs.lstatSync(current).isDirectory()) throw error;
      }
    } else if (!stat?.isDirectory()) throw new Error("Unsafe index directory");
  }
}

function checkPath(file: string, create: boolean) {
  checkDirectory(path.dirname(file), create);
  for (const suffix of ["", "-journal", "-shm", "-wal"]) {
    const stat = fs.lstatSync(file + suffix, { throwIfNoEntry: false });
    if (stat && (!stat.isFile() || stat.nlink !== 1)) throw new Error("Unsafe index file");
  }
}

function openIndex(file: string, create: boolean) {
  checkPath(file, create);
  const db = new DatabaseSync(file);
  try {
    db.exec("PRAGMA trusted_schema=OFF; PRAGMA secure_delete=ON;");
    const version = db.prepare("PRAGMA user_version").get()!.user_version;
    if (version === 0) {
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE sources (name TEXT PRIMARY KEY, stamp TEXT NOT NULL, digest TEXT NOT NULL);
        CREATE TABLE days (id INTEGER PRIMARY KEY, date TEXT UNIQUE NOT NULL, name TEXT NOT NULL, offsets TEXT NOT NULL);
        CREATE INDEX days_by_name ON days(name);
        CREATE VIRTUAL TABLE postings USING fts5(grams, content='', contentless_delete=1, detail=none, tokenize='ascii');
        PRAGMA user_version=1;
        COMMIT;`);
    } else if (version !== 1) throw new Error("Unsupported log index version");
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

async function stamp(file: Source) {
  const stat = await fsp.lstat(file.filePath, { bigint: true });
  if (!stat.isFile()) throw new Error("Not a log file");
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}

interface Update {
  name: string;
  stamp: string;
  digest: string;
  days: { date: string; offsets: string; grams: string }[];
}

function commit(db: DatabaseSync, remove: Set<string>, updates: Update[]) {
  const removeTerms = db.prepare("DELETE FROM postings WHERE rowid IN (SELECT id FROM days WHERE name=?)");
  const removeDays = db.prepare("DELETE FROM days WHERE name=?");
  const removeSource = db.prepare("DELETE FROM sources WHERE name=?");
  const addSource = db.prepare("INSERT INTO sources VALUES (?,?,?)");
  const addDay = db.prepare("INSERT INTO days(date,name,offsets) VALUES (?,?,?)");
  const addTerms = db.prepare("INSERT INTO postings(rowid,grams) VALUES (?,?)");
  // Remove all old rows first. A date can move between an annual and a monthly file.
  for (const name of remove) {
    removeTerms.run(name);
    removeDays.run(name);
    removeSource.run(name);
  }
  for (const source of updates) {
    addSource.run(source.name, source.stamp, source.digest);
    for (const day of source.days) {
      const { lastInsertRowid } = addDay.run(day.date, source.name, day.offsets);
      addTerms.run(lastInsertRowid, day.grams);
    }
  }
}

// Reads reconcile the entire snapshot before consulting postings. Startup also
// records complete source files in small transactions, so interruption leaves
// resumable work, never a partial month marked as current.
const PREBUILD_BATCH = 8;
class IndexChanged extends Error {}
type Operation =
  | { kind: "read"; needle?: string; existingOnly: boolean }
  | { kind: "update" }
  | { kind: "prebuild"; updated: number; pause?: () => Promise<boolean> };

async function reconcile(db: DatabaseSync, files: Source[], inspect: Inspect,
  operation: Operation) {
  const version = () => db.prepare("PRAGMA data_version").get()!.data_version;
  const before = version();
  // A missing FTS row looks like a valid miss. Invalidate the sources as well
  // as the postings when repairing so no reader can use incomplete results.
  let rebuild = operation.kind !== "update" && !db.prepare(
    "SELECT (SELECT count(*) FROM days) = (SELECT count(*) FROM postings) AS complete"
  ).get()!.complete;
  const rows = operation.kind !== "update" && !rebuild ? db.prepare("SELECT name, stamp, digest FROM sources").all() : [];
  const known = new Map(rows.map(row => [String(row.name), row]));
  const remove = new Set(known.keys());
  const changes = [];
  for (let i = 0; i < files.length; i += 32) {
    const group = files.slice(i, i + 32);
    const stamps = await Promise.all(group.map(stamp));
    for (const [j, file] of group.entries()) {
      const name = file.fileName;
      if (known.get(name)?.stamp === stamps[j]) remove.delete(name);
      else {
        if (operation.kind === "update") remove.add(name);
        changes.push({ file, expected: stamps[j] });
      }
    }
  }

  if (operation.kind === "read" && operation.existingOnly && (rebuild || remove.size || changes.length)) return;
  const size = operation.kind === "prebuild" ? PREBUILD_BATCH : changes.length;
  let hits: Map<string, Candidate> | undefined;
  let offset = 0;
  do {
    const updates: Update[] = [];
    for (const { file, expected } of changes.slice(offset, offset + size)) {
      const content = await fsp.readFile(file.filePath, "utf8");
      if (await stamp(file) !== expected) throw new IndexChanged("Log changed while indexing");
      const name = file.fileName;
      const digest = sourceDigest(content);
      const days = inspect(file, content).map(day => ({
        date: day.date, offsets: JSON.stringify(day), grams: documentTerms(content.slice(day.start, day.bodyEnd))
      }));
      updates.push({ name, stamp: expected, digest, days });
      known.set(name, { name, stamp: expected, digest });
    }
    const writing = rebuild || remove.size || updates.length;
    if (!writing && operation.kind === "prebuild") break;
    db.exec(writing ? "BEGIN IMMEDIATE" : "BEGIN");
    try {
      // Other connections include interactive saves. Never overwrite their
      // results with an older batch. Our own commits don't change data_version.
      if (version() !== before) throw new IndexChanged("Index changed while reading");
      if (rebuild) db.exec("DELETE FROM postings; DELETE FROM days; DELETE FROM sources;");
      if (writing) commit(db, remove, updates);
      if (operation.kind === "read") hits = candidates(db, operation.needle);
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    offset += updates.length;
    if (operation.kind === "prebuild") {
      operation.updated += updates.length;
      if (offset < changes.length && await operation.pause?.()) break;
    }
    remove.clear();
    rebuild = false;
  } while (offset < changes.length);
  return { hits, known };
}

function candidates(db: DatabaseSync, needle?: string) {
  const keys = new Set<number>();
  if (needle) terms(needle, keys, true);
  const rows = keys.size
    ? db.prepare("SELECT name, offsets FROM days WHERE id IN (SELECT rowid FROM postings WHERE postings MATCH ?)").all(tokens(keys))
    : db.prepare("SELECT name, offsets FROM days").all();
  const result = new Map<string, Candidate>();
  for (const row of rows) {
    const name = String(row.name);
    const entry = result.get(name) ?? { content: "", days: [] as DayRange[] };
    entry.days.push(JSON.parse(String(row.offsets)));
    result.set(name, entry);
  }
  return result;
}

async function withIndex<T>(file: string | undefined, create: boolean,
  operation: (db: DatabaseSync) => Promise<T>): Promise<T | undefined> {
  if (!file || (!create && !fs.existsSync(file))) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const db = openIndex(file, create);
      try { return await operation(db); }
      finally { db.close(); }
    } catch (error) {
      // Quarantine only corrupt derived databases. Locks, path errors and source
      // validation failures must never remove an existing database.
      const code = Number((error as { errcode?: number }).errcode) & 255;
      if (!create || attempt || (code !== 11 && code !== 26)) throw error;
      checkPath(file, false);
      if (["-journal", "-wal", "-shm", ".damaged"].some(suffix => fs.existsSync(file + suffix))) throw error;
      fs.renameSync(file, file + ".damaged");
    }
  }
}

export interface LogIndexTarget { root: string; file: string }

// Resolve the authenticated workspace here. Workers receive only these two
// absolute paths, never the server's credentials or a mutable workspace context.
export function logIndexTarget(): LogIndexTarget | undefined {
  if (!path.isAbsolute(process.env.LOG_ROOT || "")) return;
  const file = indexPath();
  if (file) return { root: getLogRoot(), file };
}

export async function prebuildIndexedLogs({ root, file }: LogIndexTarget,
  list: (root: string) => Promise<Source[]>, inspect: Inspect, pause?: () => Promise<boolean>) {
  const progress = { kind: "prebuild" as const, updated: 0, pause };
  for (let attempt = 0; ; attempt++) {
    checkDirectory(root, false);
    const files = await list(root);
    try {
      await withIndex(file, files.length > 0, db => reconcile(db, files, inspect, progress));
      return progress.updated;
    } catch (error) {
      // A concurrent save or deletion wins. Rediscover files once, then leave
      // persistent contention to the normal read path rather than loop.
      const { code, errcode } = error as NodeJS.ErrnoException & { errcode?: number };
      if (attempt || !(error instanceof IndexChanged || code === "ENOENT" || errcode === 5)) throw error;
    }
  }
}

export async function readIndexedLogs(files: Source[], inspect: Inspect, includeContent: boolean,
  needle?: string, existingOnly = false) {
  try {
    const snapshot = await withIndex(indexPath(), !existingOnly,
      db => reconcile(db, files, inspect, { kind: "read", needle, existingOnly }));
    if (!snapshot?.hits) return;
    const { hits, known } = snapshot;
    if (includeContent) {
      const selected = files.filter(source => hits.has(source.fileName));
      for (let i = 0; i < selected.length; i += 8) {
        await Promise.all(selected.slice(i, i + 8).map(async source => {
          const content = await fsp.readFile(source.filePath, "utf8");
          if (sourceDigest(content) !== known.get(source.fileName)?.digest) throw new Error("Log changed during search");
          hits.get(source.fileName)!.content = content;
        }));
      }
    }
    return hits;
  } catch {
    // The caller will validate and scan the Markdown, including any source errors.
    return;
  }
}

export async function updateIndexedLog(source: Source, inspect: Inspect) {
  try {
    await withIndex(indexPath(), false, db => reconcile(db, [source], inspect, { kind: "update" }));
  } catch {
    // Never report a failed save after committing the file. Recheck on the next read.
  }
}
