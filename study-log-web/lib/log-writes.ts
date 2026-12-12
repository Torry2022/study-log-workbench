import { ApiRequestError, requestJson, requestLogJson } from "./client-http";
import { normalizeDayContent, toEditableDayBody } from "./day-content";
import type { DayEntry } from "./types";

export async function writeLogDay(previous: DayEntry, content: string, baseVersion: string | null,
  write: (version: string | null) => Promise<DayEntry>): Promise<DayEntry> {
  const date = previous.date;
  for (let attempt = 0; ; attempt++) {
    let conflict: ApiRequestError | undefined;
    try {
      const saved = await write(baseVersion);
      if (saved?.date === date && saved.exists && saved.version && typeof saved.content === "string") return saved;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 409 && error.code === "LOG_CONFLICT") conflict = error;
      else if (!(error instanceof TypeError || error instanceof ApiRequestError &&
        (error.status >= 500 || error.code === "INVALID_RESPONSE"))) throw error;
    }

    const latest = await requestLogJson<{ day: DayEntry }>("/api/logs/day?date=" + encodeURIComponent(date))
      .then(result => result?.day).catch(error => {
        if (error instanceof Error && error.name === "AbortError" || error instanceof ApiRequestError && error.status === 401) throw error;
        return null;
      });
    if (latest?.date === date && latest.exists && latest.version && typeof latest.content === "string") {
      // The response can be lost after the server has already committed this edit.
      if (toEditableDayBody(date, latest.content) === toEditableDayBody(date, normalizeDayContent(date, content))) return latest;
      // A different day in the same Markdown file can change its version. Retry once
      // only with an unchanged original day and the version from that exact read.
      if (!attempt && conflict && previous.exists && previous.version === baseVersion &&
          latest.version !== baseVersion && previous.fileName === latest.fileName && previous.content === latest.content) {
        baseVersion = latest.version;
        continue;
      }
    }
    throw conflict ?? new Error("无法确认日志是否已保存，当前修改已保留，请重试");
  }
}

export interface BackupPreview {
  date: string;
  kind: "write";
  id: string;
  historicalContent: string;
  currentContent: string;
  currentVersion: string | null;
  backupVersion: string;
}

export async function restoreLogDay(preview: BackupPreview, signal: AbortSignal): Promise<DayEntry> {
  const { date, kind, id } = preview;
  const expected = toEditableDayBody(date, normalizeDayContent(date, preview.historicalContent));
  const matches = (day?: DayEntry) => Boolean(day?.date === date && day.exists && day.version &&
    typeof day.content === "string" && toEditableDayBody(date, day.content) === expected);
  const deadline = AbortSignal.timeout(30_000);
  let failure: ApiRequestError | undefined;
  try {
    const payload = await requestJson<{ day: DayEntry }>("/api/backups/restore", {
      method: "POST", signal: AbortSignal.any([signal, deadline]),
      body: JSON.stringify({ date, kind, id, baseVersion: preview.currentVersion, backupVersion: preview.backupVersion })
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
