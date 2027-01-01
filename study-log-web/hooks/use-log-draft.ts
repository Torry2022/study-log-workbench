"use client";

import { useEffect, useRef, useState } from "react";
import { FEEDBACK_DURATION_MS } from "@study-log/ui";
import { writeLogDay } from "@/lib/log-writes";
import { ApiRequestError, requestJson, requestLogJson } from "@/lib/client-http";
import { assertEditableDayBody, InvalidDayContentError, toEditableDayBody } from "@/lib/day-content";
import type { DayEntry } from "@/lib/types";
import { useDraftCapture } from "./use-draft-recovery";
import { removeDraft, type LocalDraft } from "@/lib/local-drafts";

interface Draft { date: string; body: string; savedBody: string; version: string | null }
const fromDay = (day: DayEntry): Draft => {
  const body = toEditableDayBody(day.date, day.content);
  return { date: day.date, body, savedBody: body, version: day.version };
};

export function useLogDraft(day: DayEntry | null, active: boolean, onSaved: (day: DayEntry) => void, scope: string, onInvalidLine: (line: number) => void) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const current = useRef(draft);
  current.current = draft;
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState(false);
  const [resetRevision, setResetRevision] = useState(0);
  const dirty = Boolean(draft && draft.body !== draft.savedBody);
  const recoveredConflict = dirty && day?.date === draft?.date && day?.version !== draft?.version;
  const capture = useDraftCapture(active ? scope : "", draft?.date ?? "", dirty && draft ? {
    kind: "log", target: draft.date, label: `${draft.date} 的日志`, baseVersion: draft.version, body: draft.body
  } : null, () => setError("本机暂存失败，请及时保存当前日志"));

  useEffect(() => {
    if (!day) return;
    setDraft(previous => !previous || previous.date !== day.date || previous.body === previous.savedBody ? fromDay(day) : previous);
  }, [day]);
  useEffect(() => { setError(""); setConflict(false); setSaved(false); }, [draft?.date]);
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
  function reset() { if (day) { capture.discard(); const next = fromDay(day); current.current = next; setDraft(next); setError(""); setConflict(false); setSaved(false); setResetRevision(value => value + 1); } }
  function acceptExternal(day: DayEntry) {
    capture.discard();
    const next = fromDay(day); current.current = next; setDraft(next);
    setError(""); setConflict(false); setSaved(false); setResetRevision(value => value + 1);
  }
  async function save() {
    const submitted = current.current;
    if (!active || saving.current || !submitted || day?.date !== submitted.date) return;
    try { assertEditableDayBody(submitted.body); }
    catch (error) {
      setError(error instanceof Error ? error.message : "正文格式无效");
      if (error instanceof InvalidDayContentError && error.line) onInvalidLine(error.line);
      return;
    }
    saving.current = true; setBusy(true); setError(""); setConflict(false); setSaved(false);
    try {
      const savedDay = await writeLogDay(day, submitted.body, submitted.version, async baseVersion => {
        const result = await requestJson<{ day: DayEntry }>("/api/logs/day", {
          method: "PUT", body: JSON.stringify({ date: submitted.date, content: submitted.body, baseVersion })
        });
        return result?.day;
      });
      const latest = current.current;
      if (latest?.date !== submitted.date) return;
      const next = fromDay(savedDay);
      if (latest.body !== submitted.body) next.body = latest.body;
      current.current = next;
      setDraft(next);
      setSaved(next.body === next.savedBody); onSaved(savedDay);
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
      if (error instanceof ApiRequestError && error.status === 400 && error.line && current.current === submitted) {
        onInvalidLine(error.line);
      }
      const changed = error instanceof ApiRequestError && error.code === "LOG_CONFLICT";
      setConflict(changed);
      setError(changed ? "这篇日志已在别处修改，当前草稿尚未保存" : error instanceof Error ? error.message : "保存失败，请重试");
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
    const next = { ...fromDay(day), body: savedDraft.body, version: savedDraft.baseVersion };
    if (next.body === next.savedBody) {
      await removeDraft(savedDraft.scope, savedDraft.id, savedDraft.updatedAt);
      return;
    }
    capture.adopt(savedDraft);
    current.current = next; setDraft(next); setResetRevision(value => value + 1);
    if (day.version !== savedDraft.baseVersion) { setConflict(true); setError("原日志已有变化，本机草稿已保留"); }
  }
  function replaceBody(body: string) { change(body); setResetRevision(value => value + 1); }
  return { draft, dirty, busy, error: error || (recoveredConflict ? "原日志已有变化，本机草稿已保留" : ""), conflict: conflict || recoveredConflict, saved, resetRevision, whenSettled: capture.whenSettled, change, replaceBody, reset, acceptExternal, recover, save, reload, dismissError: () => setError("") };
}
