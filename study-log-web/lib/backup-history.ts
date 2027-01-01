import { createHash } from "node:crypto";
import { normalizeDayContent } from "./day-content.ts";
import { assertUniqueDaySections, extractDayBlockFromSource } from "./log-store.ts";
import { getLogRoot } from "./config.ts";
import { assertLogDateIsNotFuture } from "./study-date.ts";
import type { DayEntry } from "./types.ts";

export interface RestoreChecks {
  instanceId?: string;
  dayVersion?: string | null;
  baseFileName?: string;
  backupVersion?: string;
}

export class BackupGuardError extends Error {
  readonly code: "no_changes" | "instance_changed" | "history_changed";
  constructor(code: BackupGuardError["code"], message: string) {
    super(message);
    this.code = code;
  }
}

export function checkBackupInstance(checks: RestoreChecks, instanceId: string | undefined) {
  if (checks.instanceId !== undefined && checks.instanceId !== instanceId) {
    throw new BackupGuardError("instance_changed", "工作台已更换，请重新打开历史版本");
  }
}

// The log reader already isolated the dated block and removed its separator.
// Compare the body without reinterpreting Markdown, including indentation.
function body(content: string) {
  return content.replace(/\r\n?/g, "\n").replace(/^[^\n]*\n?/, "").replace(/^(?:[ \t]*\n)+/, "").trimEnd();
}

export function sameDay(current: DayEntry, historical: string) {
  return current.exists && body(current.content) === body(historical);
}

export function previewState(current: DayEntry, historical: string, instanceId: string | undefined) {
  const identical = sameDay(current, historical);
  let restoreIssue: string | undefined;
  try {
    assertLogDateIsNotFuture(current.date);
    assertUniqueDaySections(normalizeDayContent(current.date, historical));
  } catch (error) {
    restoreIssue = error instanceof Error ? error.message : "请取回正文并修正后再保存";
  }
  return { instanceId, dayVersion: current.version, currentFileName: current.fileName, currentExists: current.exists,
    identical, canRestore: !identical && !restoreIssue, restoreIssue };
}

export function rejectUnchanged(current: DayEntry, historical: string) {
  if (sameDay(current, historical)) throw new BackupGuardError("no_changes", "此版本与当前日志相同，无需恢复");
}

interface Candidate {
  id: string;
  kind: "write" | "daily";
  order: string;
}
interface Version extends Omit<Candidate, "order"> {
  fileName: string;
  createdAt: string;
  sizeBytes: number;
}

const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const MAX_VERSIONS = 20;

const extractedDays = new Map<string, string | null>();
let extractedCharacters = 0;

export function extractBackupDay(source: string, fileName: string, date: string): string | null {
  // Bound the cache across workspaces. A replaced archive must never reuse
  // a previous extraction just because the name and mtime stayed the same.
  const key = JSON.stringify([getLogRoot(), fileName, date, hash(source)]);
  if (extractedDays.has(key)) {
    const content = extractedDays.get(key)!;
    extractedDays.delete(key);
    extractedDays.set(key, content);
    return content;
  }
  const content = extractDayBlockFromSource(source, fileName, date);
  const size = content?.length || 0;
  if (size <= 4_000_000) {
    while (extractedDays.size && (extractedDays.size >= 256 || extractedCharacters + size > 4_000_000)) {
      const oldest = extractedDays.keys().next().value!;
      extractedCharacters -= extractedDays.get(oldest)?.length || 0;
      extractedDays.delete(oldest);
    }
    extractedDays.set(key, content);
    extractedCharacters += size;
  }
  return content;
}

export async function historyBatch(current: DayEntry, instanceId: string | undefined, cursor: string | undefined,
  candidates: Candidate[],
  read: (item: Candidate) => Promise<{ content: string | null; fileName: string; createdAt: string }>) {
  const anchor = hash(JSON.stringify([current.date, instanceId, current.fileName, current.version]));
  const currentHash = current.exists ? hash(body(current.content)) : null;
  let after = "";
  let seen = new Set<string>();
  if (cursor) {
    try {
      if (cursor.length > 4000) throw new Error();
      const state = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      if (state.anchor !== anchor || typeof state.after !== "string" || !state.after || !Array.isArray(state.seen) ||
        state.seen.length >= MAX_VERSIONS || state.seen.some((s: unknown) => typeof s !== "string" || !/^[a-f0-9]{64}$/.test(s))) throw new Error();
      after = state.after;
      seen = new Set(state.seen);
    } catch {
      throw new BackupGuardError("history_changed", "日志或历史分页已变化，请重新打开历史版本");
    }
  }
  const pending = candidates.filter(item => !after || item.order < after)
    .sort((a, b) => a.order < b.order ? 1 : a.order > b.order ? -1 : 0);
  const versions: Version[] = [];
  let scanned = 0;
  let unavailable = 0;
  for (const item of pending) {
    // A daily archive can be much larger than a month. Defer it once a
    // meaningful result is available and never inflate two in one request.
    if (item.kind === "daily" && versions.length) break;
    // One damaged or expired snapshot must not hide older valid versions.
    const backup = await read(item).catch(() => {
      unavailable++;
      return null;
    });
    scanned++;
    after = item.order;
    if (backup?.content) {
      const digest = hash(body(backup.content));
      if (digest !== currentHash && !seen.has(digest)) {
        seen.add(digest);
        versions.push({ id: item.id, kind: item.kind, fileName: backup.fileName, createdAt: backup.createdAt,
          sizeBytes: Buffer.byteLength(backup.content) });
      }
    }
    // Do not make an available first preview wait for many unrelated saves.
    if (item.kind === "daily" || scanned >= 32 || versions.length >= 4 || seen.size >= MAX_VERSIONS ||
      !cursor && scanned >= 8 && versions.length) break;
  }
  const nextCursor = seen.size < MAX_VERSIONS && scanned < pending.length
    ? Buffer.from(JSON.stringify({ anchor, after, seen: [...seen] })).toString("base64url") : null;
  return { instanceId, versions, unavailable, write: versions.filter(v => v.kind === "write"),
    daily: versions.filter(v => v.kind === "daily"), nextCursor };
}
