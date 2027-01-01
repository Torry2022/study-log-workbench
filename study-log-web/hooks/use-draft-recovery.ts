"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { observeDrafts, putDraft, readDrafts, removeDraft, type DraftInput, type LocalDraft } from "@/lib/local-drafts";

type PendingDraft = { release?: () => void; scope: string; target: string; latest: LocalDraft; persistedAt?: number; original?: LocalDraft };
const draftId = () => globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

// While an editor is still open another tab must not take over its recovery copy.
// The browser releases the lock even when the writer exits without an unload event.
const lockName = (id: string) => "study-log-draft:" + id;
function holdDraft(id: string) {
  if (!navigator.locks) return;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  void navigator.locks.request(lockName(id), () => held).catch(() => {});
  return release;
}
async function recoverable(scope: string) {
  const items = await readDrafts(scope);
  if (!items.length || !navigator.locks?.query) return items;
  const locks = await navigator.locks.query().catch(() => null);
  const held = new Set(locks?.held?.map(lock => lock.name));
  return items.filter(item => !held.has(lockName(item.id)));
}

export function useDraftCapture(scope: string, target: string, input: DraftInput | null | undefined, onFailure: () => void) {
  const [compositionTarget, setCompositionTarget] = useState("");
  const composing = Boolean(target && compositionTarget === target);
  const pending = useRef<PendingDraft | null>(null);
  const queued = useRef<LocalDraft | null>(null);
  const adopted = useRef<LocalDraft | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const work = useRef(Promise.resolve());
  const failure = useRef(onFailure);
  const lastFailure = useRef(false);
  failure.current = onFailure;
  function run(operation: () => Promise<void>) {
    work.current = work.current.then(operation).then(() => { lastFailure.current = false; }, () => {
      if (!lastFailure.current) failure.current();
      lastFailure.current = true;
    });
  }

  function cancelTimer() {
    clearTimeout(timer.current);
    timer.current = undefined;
  }

  function flush(retry = true) {
    cancelTimer();
    const entry = queued.current;
    const owner = pending.current;
    if (!entry || !owner) return;
    queued.current = null;
    run(async () => {
      try {
        await putDraft(entry);
        owner.persistedAt = entry.updatedAt;
      } catch (error) {
        if (pending.current === owner && owner.latest === entry) {
          queued.current = entry;
          if (retry) timer.current = setTimeout(() => flush(false), 800);
        }
        throw error;
      }
      // Take over only after our own independent copy is durable.
      if (owner.original) {
        const old = owner.original;
        await removeDraft(old.scope, old.id, old.updatedAt);
        owner.original = undefined;
      }
    });
  }

  function detach() {
    cancelTimer();
    pending.current?.release?.();
    pending.current = queued.current = null;
  }

  function discard() {
    const current = pending.current;
    if (!current) return;
    detach();
    run(async () => {
      if (current.persistedAt !== undefined) await removeDraft(current.scope, current.latest.id, current.persistedAt);
      const old = current.original;
      if (old) await removeDraft(old.scope, old.id, old.updatedAt);
    });
  }

  async function ensureStored() {
    const owner = pending.current;
    if (!owner || composing) return false;
    flush(false);
    await work.current;
    return owner === pending.current && owner.persistedAt === owner.latest.updatedAt && !queued.current;
  }

  const serialized = composing ? undefined : input ? JSON.stringify(input) : input;
  useLayoutEffect(() => {
    if (!scope) {
      flush();
      const current = pending.current;
      if (current?.release) { current.release(); current.release = undefined; }
      return;
    }
    if (!target || pending.current && (pending.current.scope !== scope || pending.current.target !== target)) {
      flush(); detach();
    }
    if (!target || serialized === undefined) return;
    if (serialized === null) { discard(); return; }
    const existing = pending.current;
    const id = existing?.latest.id ?? draftId();
    const entry: LocalDraft = { ...(JSON.parse(serialized) as DraftInput), scope, id,
      updatedAt: Math.max(Date.now(), (existing?.latest.updatedAt ?? 0) + 1) };
    const submissionChanged = existing?.latest.submitted !== entry.submitted;
    if (existing) {
      existing.latest = entry;
      if (entry.kind === "log") existing.release ??= holdDraft(id);
    } else {
      const old = adopted.current;
      adopted.current = null;
      const original = old?.scope === scope && old.kind === entry.kind && old.target === entry.target ? old : undefined;
      pending.current = { scope, target, latest: entry, original, release: entry.kind === "log" ? holdDraft(id) : undefined };
    }
    queued.current = entry;
    // Write the first edit now. Bound subsequent coalescing even while typing continuously.
    if (!existing || submissionChanged || lastFailure.current || existing.latest.kind === "log" && document.hidden) flush();
    else timer.current ??= setTimeout(() => flush(), entry.kind === "log" ? 50 : 300);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, target, serialized]);

  useEffect(() => {
    const onLeave = () => flush();
    const onVisibility = () => { if (document.hidden || lastFailure.current) flush(); };
    const beforeDesktopClose = (event: Event) => {
      const pending = (event as CustomEvent<Promise<boolean>[]>).detail;
      if (!Array.isArray(pending)) return;
      flush();
      pending.push(work.current.then(() => !lastFailure.current && !queued.current));
    };
    if (window.studyLogDrafts) window.addEventListener("study-log:flush-drafts", beforeDesktopClose);
    window.addEventListener("beforeunload", onLeave);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    return () => {
      window.removeEventListener("study-log:flush-drafts", beforeDesktopClose);
      window.removeEventListener("beforeunload", onLeave);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      flush(false);
      pending.current?.release?.();
    };
    // All callbacks operate on refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const whenSettled = useCallback(() => work.current, []);
  return {
    composing,
    composition: {
      onCompositionStartCapture: () => setCompositionTarget(target),
      onCompositionEndCapture: () => setCompositionTarget("")
    },
    discard, whenSettled, ensureStored, detach,
    adopt: (draft: LocalDraft) => { adopted.current = draft; },
    saveAs: (input: DraftInput) => {
      const current = pending.current;
      if (!current) return;
      current.target = input.target;
      const previous = current.latest;
      current.latest = { ...input, scope: previous.scope, id: previous.id, updatedAt: Math.max(Date.now(), previous.updatedAt + 1) };
      queued.current = current.latest;
      flush();
    }
  };
}

export function useDraftRecovery(scope: string, ready: boolean) {
  const queried = useRef("");
  const [pending, setPending] = useState<LocalDraft[]>([]);

  useEffect(() => {
    if (!scope || !ready) return;
    if (queried.current === scope) return;
    let active = true;
    recoverable(scope).then(items => {
      if (!active) return;
      queried.current = scope;
      setPending(items.sort((left, right) => right.updatedAt - left.updatedAt));
    }).catch(() => {});
    return () => { active = false; };
  }, [scope, ready]);

  function dismiss() { setPending([]); }
  async function discard(draft: LocalDraft) {
    await removeDraft(draft.scope, draft.id, draft.updatedAt);
    setPending(items => items.filter(item => item.id !== draft.id));
  }

  const drafts = pending.filter(item => item.scope === scope);
  return { drafts, dismiss, discard, settled: queried.current === scope && !drafts.length };
}

export function useSavedDrafts(scope: string, showNewNotes: boolean, whenSettled?: () => Promise<void>) {
  const liveScope = useRef(scope);
  liveScope.current = scope;
  const [newNotes, setNewNotes] = useState<LocalDraft[]>([]);

  const readTarget = useCallback(async (kind: LocalDraft["kind"], target: string) => {
    if (!scope || !target) return;
    const items = await recoverable(scope);
    if (liveScope.current === scope) return items.sort((a, b) => b.updatedAt - a.updatedAt)
      .find(item => item.kind === kind && item.target === target);
  }, [scope]);

  useEffect(() => {
    if (!scope || !showNewNotes) {
      setNewNotes([]);
      return;
    }
    let revision = 0;
    function refresh() {
      const request = ++revision;
      void Promise.resolve(whenSettled?.()).then(() => readDrafts(scope)).then(items => {
        if (request === revision) setNewNotes(items.filter(item => item.kind === "note" && !item.target)
          .sort((a, b) => b.updatedAt - a.updatedAt));
      }).catch(() => {});
    }
    const stop = observeDrafts(scope, refresh);
    refresh();
    return () => { revision++; stop(); };
  }, [scope, showNewNotes, whenSettled]);

  return { readTarget, newNotes: newNotes.filter(item => item.scope === scope) };
}

// Entering the editor also includes switching dates while source or split mode stays open.
export function useLogDraftOnEntry(scope: string, date: string, dirty: boolean, whenSettled: () => Promise<void>,
  recover: (draft: LocalDraft) => Promise<void>, onFailure: () => void) {
  const { readTarget } = useSavedDrafts(scope, false);
  const live = useRef({ date, dirty, recover, onFailure });
  live.current = { date, dirty, recover, onFailure };
  useEffect(() => {
    if (!date || live.current.dirty) return;
    let cancelled = false;
    const current = () => !cancelled && live.current.date === date && !live.current.dirty;
    void whenSettled().then(() => readTarget("log", date)).then(saved => {
      if (saved && current()) return live.current.recover(saved);
    }).catch(() => { if (current()) live.current.onFailure(); });
    return () => { cancelled = true; };
  }, [date, readTarget, whenSettled]);
}
