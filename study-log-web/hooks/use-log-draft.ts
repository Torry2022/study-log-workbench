"use client";

import { useEffect, useRef, useState } from "react";
import { FEEDBACK_DURATION_MS } from "@study-log/ui";
import type { LogReview } from "@/components/LogReviewDialog";
import { assessDay, baseOf, LogReviewRequired, resumeRevision, reviewMessages, type DayBasis } from "@/lib/log-revision";
import { writeLogDay } from "@/lib/log-writes";
import { ApiRequestError, requestJson, requestLogJson } from "@/lib/client-http";
import { assertEditableDayBody, InvalidDayContentError } from "@/lib/day-content";
import type { DayEntry } from "@/lib/types";
import { useDraftCapture } from "./use-draft-recovery";
import { removeDraft, type LocalDraft } from "@/lib/local-drafts";

interface Draft { date: string; body: string; savedBody: string; baseDay?: DayBasis; version: string | null }
const fromDay = (day: DayEntry): Draft => {
  const baseDay = baseOf(day);
  const body = baseDay.body;
  return { date: day.date, body, savedBody: body, baseDay, version: day.version };
};

export function useLogDraft(day: DayEntry | null, active: boolean, onSaved: (day: DayEntry) => void, scope: string, onInvalidLine: (line: number) => void) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = useRef(draft);
  current.current = draft;
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<LogReview | null>(null);
  const [saved, setSaved] = useState(false);
  const [resetRevision, setResetRevision] = useState(0);
  const [inFlight, setInFlight] = useState<string>();
  const submitted = draft && inFlight !== draft.body ? inFlight : undefined;
  const dirty = Boolean(draft && (submitted !== undefined || draft.body !== draft.savedBody || !draft.baseDay ||
    (day?.date === draft.date && !day.exists && draft.baseDay.exists)));
  const scopeMatches = !day?.instanceId || scope.endsWith(":" + day.instanceId);
  const capture = useDraftCapture(active && scopeMatches ? scope : "", draft?.date ?? "", dirty && draft ? {
    kind: "log", target: draft.date, label: `${draft.date} 的日志`, baseVersion: draft.version, baseDay: draft.baseDay, submitted, body: draft.body
  } : null, () => setError("本机暂存失败，请及时保存当前日志"));

  useEffect(() => {
    if (!day) return;
    setDraft(previous => !previous || previous.date !== day.date || (previous.baseDay && previous.body === previous.savedBody && previous.baseDay.exists === day.exists) ? fromDay(day) : previous);
  }, [day]);
  useEffect(() => { setError(""); setReview(null); setSaved(false); }, [draft?.date]);
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(false), FEEDBACK_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [saved]);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protect);
    return () => window.removeEventListener("beforeunload", protect);
  }, [dirty]);

  function change(body: string) {
    if (!current.current) return;
    const next = { ...current.current, body };
    current.current = next; setDraft(next); setSaved(false);
  }
  function reset(keep = false) {
    if (!day) return;
    if (keep) capture.detach(); else capture.discard();
    const next = fromDay(day);
    current.current = next; setDraft(next);
    setInFlight(undefined); setError(""); setReview(null); setSaved(false); setResetRevision(value => value + 1);
  }
  function acceptExternal(day: DayEntry) {
    capture.discard();
    const next = fromDay(day); current.current = next; setDraft(next);
    setInFlight(undefined); setError(""); setReview(null); setSaved(false); setResetRevision(value => value + 1);
  }
  function acceptSubmission(savedDay: DayEntry, submitted: string) {
    const latest = current.current;
    if (latest?.date !== savedDay.date) return;
    setInFlight(undefined); setReview(null);
    const next = fromDay(savedDay);
    if (latest.body !== submitted) next.body = latest.body;
    current.current = next;
    setDraft(next);
    setSaved(next.body === next.savedBody);
    onSaved(savedDay);
  }
  async function save() {
    const submitted = current.current;
    if (!active || saving.current || capture.composing || !submitted || day?.date !== submitted.date) return;
    if (!scopeMatches) { setError("无法确认原工作台，未保存修改。请检查连接后重试。"); return; }
    try { assertEditableDayBody(submitted.body); }
    catch (error) {
      setError(error instanceof Error ? error.message : "正文格式无效");
      if (error instanceof InvalidDayContentError && error.line) onInvalidLine(error.line);
      return;
    }
    setInFlight(submitted.body);
    saving.current = true; setBusy(true); setError(""); setReview(null); setSaved(false);
    try {
      const savedDay = await writeLogDay(day, submitted.body, submitted.version, async baseVersion => {
        const result = await requestJson<{ day: DayEntry }>("/api/logs/day", {
          method: "PUT", body: JSON.stringify({ date: submitted.date, content: submitted.body, baseVersion,
            instanceId: day.instanceId, baseFileName: submitted.baseDay?.exists ? submitted.baseDay.file : undefined })
        });
        if (result?.day?.instanceId !== day.instanceId) throw new ApiRequestError("无法确认工作台", 200, "INVALID_RESPONSE");
        return result?.day;
      }, submitted.baseDay);
      acceptSubmission(savedDay, submitted.body);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (error instanceof ApiRequestError && error.status === 400 && error.line && current.current === submitted) {
        onInvalidLine(error.line);
      }
      if (error instanceof LogReviewRequired) {
        setReview({ error, date: submitted.date, instanceId: day.instanceId, submitted: submitted.body, base: submitted.baseDay });
      } else {
        setInFlight(undefined);
        setError(error instanceof Error ? error.message : "保存失败，请重试");
      }
    } finally { saving.current = false; setBusy(false); }
  }
  async function reload() {
    const submitted = current.current;
    if (!active || saving.current || !submitted || day?.date !== submitted.date) return;
    saving.current = true; setBusy(true); setError("");
    try {
      const { day: latest } = await requestLogJson<{ day: DayEntry }>("/api/logs/day?date=" + encodeURIComponent(submitted.date));
      if (current.current !== submitted || latest.date !== submitted.date) {
        setError("重新读取期间内容有改动，当前草稿已保留"); return;
      }
      acceptExternal(latest);
      onSaved(latest);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      setError("重新读取失败，当前草稿已保留，请重试");
    } finally { saving.current = false; setBusy(false); }
  }
  async function recover(day: DayEntry, savedDraft: LocalDraft) {
    if (day.instanceId && !savedDraft.scope.endsWith(":" + day.instanceId)) throw Error("工作台已更换，草稿无法在这里打开");
    const { baseDay, baseVersion } = resumeRevision(savedDraft, day);
    const next = { ...fromDay(day), body: savedDraft.body.replace(/\r\n?/g, "\n"), version: baseVersion, baseDay };
    if (baseDay && day.exists && next.body === next.savedBody && (!baseDay.exists || baseDay.file === day.fileName)) {
      await removeDraft(savedDraft.scope, savedDraft.id, savedDraft.updatedAt);
      return;
    }
    capture.adopt(savedDraft);
    current.current = next; setDraft(next); setResetRevision(value => value + 1);
    const reason = assessDay(baseDay, day);
    if (reason !== "unchanged") setError(reviewMessages[reason]);
  }
  function editComparison(body: string, latest?: DayEntry) {
    if (!current.current) return;
    const next = { ...(latest ? fromDay(latest) : current.current), body };
    current.current = next; setDraft(next); setSaved(false); setInFlight(undefined);
    setReview(null); setError(""); setResetRevision(n => n + 1);
    if (latest) onSaved(latest);
  }
  function replaceBody(body: string) { change(body); setResetRevision(value => value + 1); }
  return { draft, dirty, busy, error, composition: capture.composition, review, closeReview: () => setReview(null), acceptSubmission,
    saved, resetRevision, whenSettled: capture.whenSettled, ensureStored: capture.ensureStored,
    change, replaceBody, editComparison, reset, acceptExternal, recover, save, reload, dismissError: () => setError("") };
}
