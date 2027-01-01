import { normalizeDayContent, toEditableDayBody } from "./day-content.ts";
import type { LocalDraft } from "./local-drafts";
import type { DayEntry } from "./types";

export type DayBasis = NonNullable<LocalDraft["baseDay"]>;
export const reviewMessages = {
  changed: "这篇日志已在别处修改，本机草稿尚未保存。",
  created: "这一天已在别处新建日志，本机草稿没有覆盖它。",
  deleted: "这篇日志已在别处删除，本机草稿仍可编辑。",
  moved: "日志所在的文件变了，无法确认草稿对应的版本。",
  unknown: "这份草稿没有编辑前的记录，无法确认当天内容是否变化。",
  unavailable: "暂时无法确认保存结果，请稍后重新核对。",
  busy: "保存期间文件再次变化，请重新核对后再保存。",
  unchanged: "当天的原文没有变化，可以继续编辑并保存。"
};
export type ReviewReason = keyof typeof reviewMessages;

export function baseOf(day: DayEntry): DayBasis {
  return { file: day.fileName, exists: day.exists, body: toEditableDayBody(day.date, day.content).replace(/\r\n?/g, "\n") };
}

export function recoveredBase(draft: LocalDraft, current: DayEntry): DayBasis | undefined {
  const base = draft.baseDay;
  if (base && typeof base.file === "string" && base.file && typeof base.body === "string" &&
      typeof base.exists === "boolean" && base.exists === (draft.baseVersion !== null)) return base;
  // An exact version match can recover an old draft's original day, never infer it from today's file.
  return current.exists && current.version && current.version === draft.baseVersion ? baseOf(current) : undefined;
}

// A later edit may undo the submitted change while its response is still pending.
export function resumeRevision(draft: LocalDraft, current: DayEntry) {
  const basis = recoveredBase(draft, current);
  if (typeof draft.submitted === "string" && matchesSubmission(current, draft.submitted, basis)) {
    return { baseDay: baseOf(current), baseVersion: current.version };
  }
  return { baseDay: basis, baseVersion: draft.baseVersion };
}

export function assessDay(base: DayBasis | undefined, current: DayEntry): ReviewReason {
  if (!base) return "unknown";
  if (current.exists !== base.exists) return current.exists ? "created" : "deleted";
  if (current.fileName !== base.file) return "moved";
  return base.body === baseOf(current).body ? "unchanged" : "changed";
}

export function matchesSubmission(current: DayEntry, body: string, base: DayBasis | undefined): boolean {
  if (!current.exists || !base || (base.exists && current.fileName !== base.file)) return false;
  return baseOf(current).body === toEditableDayBody(current.date, normalizeDayContent(current.date, body)).replace(/\r\n?/g, "\n");
}

export class LogReviewRequired extends Error {
  readonly reason: ReviewReason;
  readonly latest: DayEntry | null;
  constructor(reason: ReviewReason, latest: DayEntry | null) {
    super(reviewMessages[reason]);
    this.reason = reason;
    this.latest = latest;
  }
}

export function validDay(day: DayEntry | null | undefined, date: string): day is DayEntry {
  return day?.date === date && typeof day.content === "string" && Boolean(day.fileName) &&
    (day.exists === true ? typeof day.version === "string" && !!day.version : day.exists === false && day.version === null);
}

// Only a user-initiated save enters this loop. A lost response may be checked, never replayed blindly.
export async function checkWrite(date: string, body: string, base: DayBasis | undefined, version: string | null,
  write: (version: string | null) => Promise<DayEntry | "uncertain" | "conflict">,
  read: () => Promise<DayEntry | null>) {
  if (!base || base.exists !== Boolean(version)) throw new LogReviewRequired("unknown", await read());
  for (let attempt = 0; ; attempt++) {
    const saved = await write(version);
    if (typeof saved !== "string" && validDay(saved, date) && matchesSubmission(saved, body, base)) return saved;
    const latest = await read();
    if (!validDay(latest, date)) throw new LogReviewRequired("unavailable", null);
    if (matchesSubmission(latest, body, base)) return latest;
    const state = assessDay(base, latest);
    if (state !== "unchanged") throw new LogReviewRequired(state, latest);
    if (saved !== "conflict") throw new LogReviewRequired("unavailable", latest);
    if (attempt || version === latest.version) throw new LogReviewRequired("busy", latest);
    version = latest.version;
  }
}
