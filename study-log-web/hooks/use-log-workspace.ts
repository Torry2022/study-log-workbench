"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { requestLogJson } from "@/lib/client-http";
import { isValidLogDate } from "@/lib/study-date";
import type { DayEntry, DaySummary, MonthSummary } from "@/lib/types";
import type { ReaderVisit, ReadingOrigin, ReadingVisit, SearchListVisit } from "@/lib/reading-visit";
import type { WorkspaceTransitionKind } from "./use-workspace-transition";
import { readLogReloadContext } from "@/lib/log-reload-restore";

export type WorkspaceView = "log" | "favorites" | "notes" | "stats" | "qa";
interface Selection { view: WorkspaceView; month: string; date: string; heading: string; noteId: string; statsMonth: string; sessionId: string }
const empty: Selection = { view: "log", month: "", date: "", heading: "", noteId: "", statsMonth: "", sessionId: "" };

function needsLeave(current: Selection, next: Selection) {
  return current.view !== next.view || current.date !== next.date ||
    (current.view === "notes" && current.noteId !== next.noteId) ||
    (current.view === "stats" && current.statsMonth !== next.statsMonth) ||
    (current.view === "qa" && current.sessionId !== next.sessionId);
}

function readLocation(): Selection {
  const url = new URL(window.location.href);
  const date = url.searchParams.get("date") || "";
  const month = url.searchParams.get("month") || "";
  const heading = url.searchParams.get("heading") || "";
  const view = url.searchParams.get("view") || "log";
  const noteId = url.searchParams.get("note") || "";
  const sessionId = url.searchParams.get("session") || "";
  return {
    view: ["favorites", "notes", "stats", "qa"].includes(view) ? view as WorkspaceView : "log",
    sessionId: /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(sessionId) ? sessionId.toLowerCase() : "",
    noteId: noteId.length <= 4096 && !/[\u0000-\u001f]/.test(noteId) ? noteId : "",
    statsMonth: view === "stats" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : "",
    month: isValidLogDate(date) ? date.slice(0, 7) : /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : "",
    date: isValidLogDate(date) ? date : "",
    heading: heading.length <= 4096 && !/[\u0000-\u001f]/.test(heading) ? heading : ""
  };
}

function writeLocation(selection: Selection, replace = false, force = false) {
  const url = new URL(window.location.href);
  for (const name of ["view", "month", "date", "heading", "note", "session"]) url.searchParams.delete(name);
  url.searchParams.set("view", selection.view);
  if (selection.view === "stats" && selection.statsMonth) url.searchParams.set("month", selection.statsMonth);
  else if (selection.view !== "stats" && selection.month) url.searchParams.set("month", selection.month);
  if (selection.view === "notes" && selection.noteId) url.searchParams.set("note", selection.noteId);
  if (selection.view === "qa" && selection.sessionId) url.searchParams.set("session", selection.sessionId);
  if (selection.date) url.searchParams.set("date", selection.date);
  if (selection.heading) url.searchParams.set("heading", selection.heading);
  const index = Number.isInteger(window.history.state?.studyLogIndex) ? window.history.state.studyLogIndex : 0;
  if (force || replace || url.href !== window.location.href) window.history[replace ? "replaceState" : "pushState"](
    replace ? { ...window.history.state, studyLogIndex: index } : { studyLogIndex: index + 1 }, "", url);
}

const cancelled = (error: unknown, signal: AbortSignal) => signal.aborted || (error instanceof Error && error.name === "AbortError");

type TransitionRunner = (kind: WorkspaceTransitionKind, update: () => void, options?: { waitForReady?: boolean }) => Promise<boolean>;

interface Reference {
  from: ReadingOrigin;
  results?: SearchListVisit;
  link?: HTMLAnchorElement;
  resolve: (day: DayEntry) => Promise<string | null>;
}

async function fetchReference(date: string, current: Selection) {
  const month = date.slice(0, 7);
  const [{ day }, list] = await Promise.all([
    requestLogJson<{ day: DayEntry }>(`/api/logs/day?date=${encodeURIComponent(date)}`),
    month === current.month ? null : requestLogJson<{ days: DaySummary[] }>(`/api/logs?month=${encodeURIComponent(month)}`)
  ]);
  if (!day.exists || day.date !== date) throw new Error("未找到目标日志");
  return { day, list };
}

export function useLogWorkspace(active: boolean, beforeLeave?: RefObject<() => Promise<boolean>>, runTransition?: TransitionRunner) {
  const [selection, setSelection] = useState<Selection>(() => {
    const reload = typeof window !== "undefined" ? window.__studyLogReload : null;
    return reload?.active ? { ...readLocation(), month: reload.snapshot.date.slice(0, 7), date: reload.snapshot.date } : empty;
  });
  const [reloadContext, setReloadContext] = useState(() => typeof window !== "undefined" && window.__studyLogReload?.active
    ? readLogReloadContext(window.__studyLogReload.snapshot.context) : null);
  const [months, setMonths] = useState<MonthSummary[]>([]);
  const monthsRef = useRef<MonthSummary[]>([]);
  const [days, setDays] = useState<DaySummary[]>([]);
  const [day, setDay] = useState<DayEntry | null>(null);
  const [errors, setErrors] = useState({ months: "", days: "", day: "" });
  const [loading, setLoading] = useState({ months: true, days: false, day: false });
  const [revision, setRevision] = useState(0);
  const [listRevision, setListRevision] = useState(0);
  const [settled, setSettled] = useState({ months: "", days: "", day: "" });
  const monthsKey = `${revision}:${listRevision}`;
  const daysKey = `${monthsKey}:${selection.month}`;
  const dayKey = `${revision}:${selection.date}`;
  const monthsLoading = loading.months || settled.months !== monthsKey;
  const monthsError = settled.months === monthsKey ? errors.months : "";
  const daysLoading = monthsLoading || Boolean(selection.month && (loading.days || settled.days !== daysKey));
  const daysError = monthsError || (settled.days === daysKey ? errors.days : "");
  const dayLoading = daysLoading || Boolean(selection.date && (loading.day || settled.day !== dayKey));
  const dayError = daysError || (settled.day === dayKey ? errors.day : "");
  const [scrollTarget, setScrollTarget] = useState<number | null>(null);
  const [navigationRevision, setNavigationRevision] = useState(0);
  const currentSelection = useRef(selection);
  currentSelection.current = selection;
  const acceptedIndex = useRef(0);
  const navigationAttempt = useRef(0);
  const visits = useRef(new Map<number, ReadingVisit>());
  const [visit, setVisit] = useState<ReadingVisit>();
  const captureReader = useRef<(link?: HTMLAnchorElement) => ReaderVisit | undefined>(() => undefined);
  const restoreReader = useRef<(point?: ReaderVisit) => void>(() => {});
  const returnError = useRef<(error: string) => void>(() => {});
  const prepared = useRef<Awaited<ReturnType<typeof fetchReference>> | null>(null);

  function snapshot(link?: HTMLAnchorElement): ReadingVisit {
    return {
      ...visits.current.get(acceptedIndex.current),
      scroll: window.scrollY,
      reader: currentSelection.current.view === "log" ? captureReader.current(link) : undefined
    };
  }

  useEffect(() => {
    if (active) return;
    navigationAttempt.current++;
    prepared.current = null;
    visits.current.clear();
    setVisit(undefined);
  }, [active]);

  useEffect(() => {
    if (!visit || selection.view === "log" || selection.view === "qa" || visit.scroll === undefined) return;
    const frame = requestAnimationFrame(() => window.scrollTo({ top: visit.scroll, behavior: "instant" }));
    return () => cancelAnimationFrame(frame);
  }, [selection.view, visit]);

  useEffect(() => {
    if (!active || selection.view !== "log" || dayError ||
        (selection.date && window.__studyLogReload?.snapshot.date !== selection.date)) {
      window.__studyLogReload?.finish();
      setReloadContext(null);
    } else if (!dayLoading) setReloadContext(null);
  }, [active, selection.view, selection.date, dayError, dayLoading]);

  useEffect(() => {
    const restore = async (initial = false) => {
      const attempt = ++navigationAttempt.current;
      const target = readLocation();
      if (!target.statsMonth) target.statsMonth = currentSelection.current.statsMonth;
      if (!target.month) target.month = monthsRef.current[0]?.id || "";
      const index = window.history.state?.studyLogIndex || 0;
      // A cancelled pop returns to the still visible entry. Do not restore twice.
      if (!initial && index === acceptedIndex.current) return;
      const previous = acceptedIndex.current;
      const origin = initial ? undefined : snapshot();
      const point = visits.current.get(index);
      const undo = () => {
        if (Number.isInteger(index) && index !== previous) window.history.go(previous - index);
        else writeLocation(currentSelection.current, true);
      };
      try {
        const incoming = point?.reader && target.view === "log" && target.date !== currentSelection.current.date
          ? await fetchReference(target.date, currentSelection.current) : null;
        if (attempt !== navigationAttempt.current) return;
        if (!initial && needsLeave(currentSelection.current, target) && beforeLeave?.current) {
          const accepted = await beforeLeave.current();
          if (attempt !== navigationAttempt.current) return;
          if (!accepted) { undo(); return; }
        }
        prepared.current = incoming;
      } catch (error) {
        if (attempt !== navigationAttempt.current) return;
        undo();
        returnError.current(error instanceof Error ? error.message : "无法返回，请重试");
        return;
      }
      if (origin && visits.current.has(previous)) visits.current.set(previous, origin);
      if (!initial) {
        setVisit(point ? { ...point } : undefined);
        restoreReader.current(point?.reader);
      }
      acceptedIndex.current = index;
      currentSelection.current = target;
      setSelection(target);
      setNavigationRevision(value => value + 1);
      const saved = window.history.state?.studyLogScrollY;
      setScrollTarget(Number.isFinite(saved) ? saved : null);
    };
    void restore(true);
    const reload = window.__studyLogReload;
    const previous = reload?.active ? reload.scrollRestoration : window.history.scrollRestoration;
    // The prepaint guard yields to this hook's existing history ownership.
    if (reload?.active) reload.scrollRestoration = "manual";
    window.history.scrollRestoration = "manual";
    const onPopState = () => { void restore(); };
    window.addEventListener("popstate", onPopState);
    return () => { navigationAttempt.current++; window.removeEventListener("popstate", onPopState); window.history.scrollRestoration = previous; };
  }, [beforeLeave]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    setLoading(value => ({ ...value, months: true }));
    setErrors(value => ({ ...value, months: "" }));
    requestLogJson<{ months: MonthSummary[] }>("/api/logs/months", controller.signal)
      .then(result => {
        controller.signal.throwIfAborted();
        monthsRef.current = result.months;
        setMonths(result.months);
        setSelection(current => current.month ? current : { ...current, month: result.months[0]?.id || "" });
      })
      .catch(error => { if (!cancelled(error, controller.signal)) setErrors(value => ({ ...value, months: error.message })); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(value => ({ ...value, months: false })); setSettled(value => ({ ...value, months: monthsKey })); } });
    return () => controller.abort();
  }, [active, revision, listRevision]);

  useEffect(() => {
    if (!active || !selection.month || monthsLoading || monthsError) return;
    const month = selection.month;
    const controller = new AbortController();
    setLoading(value => ({ ...value, days: true }));
    setErrors(value => ({ ...value, days: "" }));
    const list = prepared.current?.day.date.slice(0, 7) === month ? prepared.current.list : null;
    (list ? Promise.resolve(list) : requestLogJson<{ days: DaySummary[] }>(`/api/logs?month=${encodeURIComponent(month)}`, controller.signal))
      .then(result => {
        controller.signal.throwIfAborted();
        if (currentSelection.current.month !== month) return;
        setDays(result.days);
        setSelection(current => {
          if (current.month !== month || current.date) return current;
          const next = { ...current, date: result.days[0]?.date || "" };
          return next;
        });
      })
      .catch(error => { if (!cancelled(error, controller.signal)) setErrors(value => ({ ...value, days: error.message })); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(value => ({ ...value, days: false })); setSettled(value => ({ ...value, days: daysKey })); } });
    return () => controller.abort();
  }, [active, selection.month, revision, listRevision, monthsLoading, monthsError]);

  useEffect(() => {
    if (!active || daysLoading || daysError) return;
    setErrors(value => ({ ...value, day: "" }));
    if (!selection.date) { setLoading(value => ({ ...value, day: false })); return; }
    const controller = new AbortController();
    setLoading(value => ({ ...value, day: true }));
    const incoming = prepared.current?.day;
    prepared.current = null;
    (incoming?.date === selection.date ? Promise.resolve({ day: incoming }) :
      requestLogJson<{ day: DayEntry }>(`/api/logs/day?date=${encodeURIComponent(selection.date)}`, controller.signal))
      .then(result => { controller.signal.throwIfAborted(); if (currentSelection.current.date === result.day.date) setDay(result.day); })
      .catch(error => { if (!cancelled(error, controller.signal)) setErrors(value => ({ ...value, day: error.message })); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(value => ({ ...value, day: false })); setSettled(value => ({ ...value, day: dayKey })); } });
    return () => controller.abort();
  }, [active, selection.date, revision, daysLoading, daysError]);

  useEffect(() => {
    if (selection.month) { writeLocation(selection, true); acceptedIndex.current = window.history.state.studyLogIndex; }
  }, [selection]);

  const navigate = useCallback(async (next: Selection, onSelect?: () => void, reference?: Reference) => {
    const attempt = ++navigationAttempt.current;
    const previous = currentSelection.current;
    const previousIndex = acceptedIndex.current;
    const origin = reference || visits.current.has(previousIndex) ? snapshot(reference?.link) : undefined;
    let incoming: Awaited<ReturnType<typeof fetchReference>> | null = null;
    if (reference) {
      try {
        incoming = await fetchReference(next.date, previous);
        if (attempt !== navigationAttempt.current) return false;
        const heading = await reference.resolve(incoming.day);
        if (attempt !== navigationAttempt.current || heading === null) return false;
        next.heading = heading;
        if (reference.from === "log" && next.date === previous.date && next.heading === previous.heading) return false;
      } catch (error) {
        if (attempt !== navigationAttempt.current) return false;
        throw error;
      }
    }
    if (needsLeave(currentSelection.current, next) && beforeLeave?.current && !(await beforeLeave.current())) return false;
    if (attempt !== navigationAttempt.current) return false;
    const resetLogScroll = next.view === "log" && !next.heading &&
      (next.date !== currentSelection.current.date || next.month !== currentSelection.current.month);
    window.history.replaceState({ ...window.history.state, studyLogScrollY: window.scrollY }, "");
    const commit = () => {
      if (attempt !== navigationAttempt.current) return;
      prepared.current = next.date === previous.date ? null : incoming;
      if (incoming && next.date === previous.date && reference?.from === "qa") setDay(incoming.day);
      if (resetLogScroll) window.scrollTo({ top: 0, behavior: "instant" });
      setScrollTarget(null);
      setNavigationRevision(value => value + 1);
      currentSelection.current = next;
      setSelection(next); writeLocation(next, false, Boolean(reference));
      acceptedIndex.current = window.history.state?.studyLogIndex || 0;
      if (previousIndex !== acceptedIndex.current) {
        for (const index of visits.current.keys()) if (index > previousIndex) visits.current.delete(index);
        if (origin) visits.current.set(previousIndex, reference ? { ...origin, results: reference.results } : origin);
        const destination = reference ? { from: reference.from } : undefined;
        if (destination) visits.current.set(acceptedIndex.current, destination);
        setVisit(destination);
      }
      onSelect?.();
    };
    if (runTransition && previous.view !== next.view) return await runTransition("workspace", commit, { waitForReady: true }) && attempt === navigationAttempt.current;
    else if (runTransition && next.view === "log" && (previous.date !== next.date || previous.month !== next.month)) return await runTransition("log-document", commit, { waitForReady: true }) && attempt === navigationAttempt.current;
    else commit();
    return true;
  }, [beforeLeave, runTransition]);
  const selectMonth = useCallback((month: string) => {
    const current = currentSelection.current;
    // Re-selecting the current month must not clear a day that is already open.
    if (current.month === month) {
      if (current.view !== "log") void navigate({ ...current, view: "log" });
      return;
    }
    void navigate({ ...current, view: "log", month, date: "", heading: "" });
  }, [navigate]);
  const selectDate = useCallback((date: string, heading = "", onSelect?: () => void) => navigate({ ...currentSelection.current, view: "log", month: date.slice(0, 7), date, heading }, onSelect), [navigate]);
  const openReference = useCallback((date: string, reference: Reference, onSelect?: () => void) =>
    navigate({ ...currentSelection.current, view: "log", month: date.slice(0, 7), date, heading: "" }, onSelect, reference), [navigate]);
  const selectView = useCallback((view: WorkspaceView) => navigate({ ...currentSelection.current, view }), [navigate]);
  const selectNote = useCallback((noteId: string) => navigate({ ...currentSelection.current, view: "notes", noteId }), [navigate]);
  const selectStatsMonth = useCallback((statsMonth: string) => navigate({ ...currentSelection.current, view: "stats", statsMonth }), [navigate]);
  const replaceDefaultStatsMonth = useCallback((statsMonth: string) => {
    const current = currentSelection.current;
    if (current.view !== "stats" || current.statsMonth || readLocation().view !== "stats") return;
    const next = { ...current, statsMonth };
    currentSelection.current = next;
    setSelection(next);
    writeLocation(next, true);
  }, []);
  const selectRagSession = useCallback((sessionId: string) => navigate({ ...currentSelection.current, view: "qa", sessionId }), [navigate]);
  // A successful save updates the current address without navigating away from its answer.
  const replaceRagSession = useCallback((sessionId: string) => {
    const next = { ...currentSelection.current, sessionId }; currentSelection.current = next;
    setSelection(next); writeLocation(next, true);
  }, []);
  const acceptSaved = useCallback((saved: DayEntry) => {
    if (saved.date === currentSelection.current.date) setDay(saved);
    setListRevision(value => value + 1);
  }, []);
  const acceptDeleted = useCallback((deleted: DayEntry) => {
    if (deleted.date === currentSelection.current.date) {
      const next = { ...currentSelection.current, month: "", date: "", heading: "" };
      currentSelection.current = next;
      setSelection(next); setDay(null); setDays([]); setMonths([]); monthsRef.current = [];
      writeLocation(next, true);
      setNavigationRevision(value => value + 1);
    }
    setListRevision(value => value + 1);
  }, []);
  return {
    months: monthsLoading && !monthsError && reloadContext ? reloadContext.months : months,
    days: daysLoading && !daysError && reloadContext ? reloadContext.days : days,
    reloadContext, openReference, visit, captureReader, restoreReader, returnError,
    day: day?.date === selection.date ? day : null, selection, selectMonth, selectDate, selectView, selectNote, selectStatsMonth, replaceDefaultStatsMonth, selectRagSession, replaceRagSession, scrollTarget, navigationRevision,
    monthsLoading, monthsError,
    navigationLoading: daysLoading,
    navigationError: daysError,
    acceptSaved, acceptDeleted,
    loading: !dayError && dayLoading,
    error: dayError,
    retry: () => setRevision(value => value + 1)
  };
}
