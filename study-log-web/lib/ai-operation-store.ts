import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import type { AiOperation, AiOperationFailure, AiOperationKind, AiOperationState } from "./ai-operation-types.ts";

export class AiOperationError extends Error {
  readonly code: string; readonly status: number;
  constructor(code: string, message: string, status = 409) { super(message); this.code = code; this.status = status; }
}
export interface AiOperationRecord extends AiOperation { input: unknown; owner: string | null; settlementPending: boolean; cancelRequested: boolean }
const uuid = (value: string) => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value);

function checkedStateFile(root: string) {
  if (!path.isAbsolute(root)) throw new Error("Explicit AI operation root required");
  let current = path.parse(root).root;
  for (const part of root.slice(current.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    const stat = fs.lstatSync(current);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error("Unsafe AI operation root");
  }
  const state = path.join(root, "state"); fs.mkdirSync(state, { recursive: true, mode: 0o700 });
  if (!fs.lstatSync(state).isDirectory() || fs.lstatSync(state).isSymbolicLink()) throw new Error("Unsafe AI state directory");
  const file = path.join(state, "ai-operations.sqlite");
  for (const candidate of [file, file + "-journal", file + "-wal", file + "-shm"]) {
    let stat: fs.Stats;
    try { stat = fs.lstatSync(candidate); }
    catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") continue; throw error; }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1) throw new Error("Unsafe AI operation database");
  }
  return file;
}

export class AiOperationStore {
  private db: DatabaseSync;
  readonly root: string;
  constructor(root: string) {
    this.root = root;
    const file = checkedStateFile(root);
    this.db = new DatabaseSync(file);
    const version = this.db.prepare("PRAGMA user_version").get()!.user_version;
    if (version !== 0 && version !== 1) { this.db.close(); throw new Error("Unsupported AI operation database"); }
    this.db.exec("PRAGMA busy_timeout=1000; PRAGMA journal_mode=DELETE; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON; PRAGMA max_page_count=32768;");
    this.db.exec(`CREATE TABLE IF NOT EXISTS operations (
      id TEXT PRIMARY KEY, kind TEXT NOT NULL, model_id TEXT NOT NULL, fingerprint TEXT NOT NULL,
      state TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, input TEXT,
      result TEXT, error TEXT, owner TEXT, settlement_pending INTEGER NOT NULL DEFAULT 0, cancel_requested INTEGER NOT NULL DEFAULT 0)`);
    this.db.exec("PRAGMA user_version=1;");
    fs.chmodSync(file, 0o600);
  }
  private decode(row: Record<string, unknown>): AiOperationRecord {
    return { id: row.id as string, kind: row.kind as AiOperationKind, modelId: row.model_id as string,
      state: row.state as AiOperationState, createdAt: row.created_at as string, updatedAt: row.updated_at as string,
      result: row.result === null ? null : JSON.parse(row.result as string), error: row.error === null ? null : JSON.parse(row.error as string),
      input: row.input === null ? null : JSON.parse(row.input as string), owner: row.owner as string | null,
      settlementPending: row.settlement_pending === 1, cancelRequested: row.cancel_requested === 1 };
  }
  get(id: string): AiOperationRecord {
    if (!uuid(id)) throw new AiOperationError("AI_OPERATION_NOT_FOUND", "操作记录不存在", 404);
    const row = this.db.prepare("SELECT * FROM operations WHERE id=?").get(id);
    if (!row) throw new AiOperationError("AI_OPERATION_NOT_FOUND", "操作记录不存在", 404);
    return this.decode(row);
  }
  create(id: string, kind: AiOperationKind, modelId: string, input: unknown): AiOperationRecord {
    if (!uuid(id) || !uuid(modelId)) throw new AiOperationError("AI_OPERATION_INVALID", "请选择模型并重新发起操作", 400);
    const raw = JSON.stringify(input);
    if (raw === undefined || Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new AiOperationError("AI_OPERATION_TOO_LARGE", "操作材料超过大小限制", 413);
    const fingerprint = createHash("sha256").update(JSON.stringify([kind, modelId, input])).digest("hex");
    const timestamp = new Date().toISOString();
    this.db.prepare("INSERT OR IGNORE INTO operations(id,kind,model_id,fingerprint,state,created_at,updated_at,input) VALUES (?,?,?,?,'queued',?,?,?)")
      .run(id, kind, modelId, fingerprint, timestamp, timestamp, raw);
    const row = this.db.prepare("SELECT * FROM operations WHERE id=?").get(id)!;
    if (row.fingerprint !== fingerprint) throw new AiOperationError("AI_OPERATION_CONFLICT", "操作标识已用于其他内容，请重新发起", 409);
    return this.decode(row);
  }
  claim(id: string, owner: string): boolean {
    return this.db.prepare("UPDATE operations SET state='running',owner=?,updated_at=? WHERE id=? AND state='queued'")
      .run(owner, new Date().toISOString(), id).changes === 1;
  }
  finish(id: string, state: "completed" | "failed" | "cancelled", result: unknown, error: AiOperationFailure | null): void {
    this.db.prepare("UPDATE operations SET state=?,result=?,error=?,input=NULL,owner=NULL,settlement_pending=1,updated_at=? WHERE id=? AND state IN ('queued','running')")
      .run(state, result === null ? null : JSON.stringify(result), error === null ? null : JSON.stringify(error), new Date().toISOString(), id);
  }
  settled(id: string): void { this.db.prepare("UPDATE operations SET settlement_pending=0 WHERE id=?").run(id); }
  cancel(id: string): void {
    this.get(id);
    this.db.prepare("UPDATE operations SET cancel_requested=1 WHERE id=? AND state IN ('queued','running')").run(id);
  }
  pending(): AiOperationRecord[] {
    return this.db.prepare("SELECT id,kind,model_id,state,created_at,updated_at,NULL as input,NULL as result,error,owner,settlement_pending,cancel_requested FROM operations WHERE state IN ('queued','running') OR settlement_pending=1 ORDER BY created_at,id").all().map(row => this.decode(row));
  }
  close(): void { this.db.close(); }
}

export function aiOperationView(record: AiOperationRecord): AiOperation {
  const { id, kind, modelId, state, createdAt, updatedAt, result, error } = record;
  return { id, kind, modelId, state, createdAt, updatedAt, result, error };
}
