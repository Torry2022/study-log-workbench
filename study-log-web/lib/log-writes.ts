import { ApiRequestError, requestJson, requestLogJson } from "./client-http";
import { normalizeDayContent, toEditableDayBody } from "./day-content";
import type { DayEntry } from "./types";
import { checkWrite, validDay, type DayBasis } from "./log-revision";

export async function readForReview(date: string, instanceId: string | undefined): Promise<DayEntry | null> {
  try {
    const { day } = await requestJson<{ day: DayEntry }>("/api/logs/day?date=" + encodeURIComponent(date), { cache: "no-store" });
    return validDay(day, date) && day.instanceId === instanceId ? day : null;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError" || error instanceof ApiRequestError && error.status === 401) throw error;
    return null;
  }
}

export function writeLogDay(previous: DayEntry, content: string, baseVersion: string | null,
  write: (version: string | null) => Promise<DayEntry>, base: DayBasis | undefined): Promise<DayEntry> {
  const date = previous.date;
  return checkWrite(date, content, base, baseVersion, async version => {
    try {
      return await write(version);
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409 && error.code === "LOG_CONFLICT") return "conflict";
      if (error instanceof TypeError || error instanceof ApiRequestError &&
        (error.status >= 500 || error.code === "INVALID_RESPONSE")) return "uncertain";
      throw error;
    }
  }, () => readForReview(date, previous.instanceId));
}

export interface BackupPreview {
  date: string;
  kind: "write" | "daily";
  id: string;
  historicalContent: string;
  currentContent: string;
  currentVersion: string | null;
  backupVersion: string;
  instanceId?: string;
  currentFileName: string;
  dayVersion: string | null;
  currentExists: boolean;
  identical: boolean;
  canRestore: boolean;
  restoreIssue?: string;
}

export async function restoreLogDay(preview: BackupPreview, signal: AbortSignal): Promise<DayEntry> {
  const { date, kind, id } = preview;
  const expected = toEditableDayBody(date, normalizeDayContent(date, preview.historicalContent));
  const matches = (day?: DayEntry) => Boolean(day?.date === date && day.instanceId === preview.instanceId && day.exists && day.version &&
    typeof day.content === "string" && toEditableDayBody(date, day.content) === expected);
  const deadline = AbortSignal.timeout(30_000);
  let failure: ApiRequestError | undefined;
  try {
    const payload = await requestJson<{ day: DayEntry }>("/api/backups/restore", {
      method: "POST", signal: AbortSignal.any([signal, deadline]),
      body: JSON.stringify({ date, kind, id, baseVersion: preview.currentVersion, backupVersion: preview.backupVersion,
        instanceId: preview.instanceId, dayVersion: preview.dayVersion, baseFileName: preview.currentFileName })
    });
    if (matches(payload?.day)) return payload.day;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status >= 500) failure = error;
    else if (!deadline.aborted && !(error instanceof TypeError || error instanceof ApiRequestError &&
      error.code === "INVALID_RESPONSE")) throw error;
  }

  // Never repeat a restore. An unchanged day cannot prove a lost write succeeded.
  signal.throwIfAborted();
  if (toEditableDayBody(date, preview.currentContent) !== expected) {
    const latest = await requestLogJson<{ day: DayEntry }>("/api/logs/day?date=" + encodeURIComponent(date), signal)
      .catch(error => {
        if (signal.aborted || error instanceof ApiRequestError && error.status === 401) throw error;
        return null;
      });
    if (latest && matches(latest.day)) return latest.day;
    if (failure && latest?.day?.date === date && latest.day.content === preview.currentContent) throw failure;
  }
  throw new ApiRequestError("无法确认是否已恢复，请重新预览并核对当前日志", 409, "RESTORE_UNCONFIRMED");
}
