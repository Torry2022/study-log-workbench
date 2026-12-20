"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { observeDrafts, putDraft, readDrafts, removeDraft, type DraftInput, type LocalDraft } from "@/lib/local-drafts";

type PendingDraft = { id: string; scope: string; target: string; latest: LocalDraft };
const draftId = () => globalThis.crypto.randomUUID?.() ?? Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

export function useDraftCapture(scope: string, target: string, input: DraftInput | null | undefined, onFailure: () => void) {
  const pending = useRef<PendingDraft | null>(null);
  const queued = useRef<LocalDraft | null>(null);
  const adopted = useRef<LocalDraft | null>(null);
  const debounced = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const maximum = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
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

  function flush() {
    clearTimeout(debounced.current);
    clearTimeout(maximum.current);
    debounced.current = maximum.current = undefined;
    const entry = queued.current;
    if (!entry) return;
    queued.current = null;
    const original = adopted.current;
    const replacesOriginal = original?.scope === entry.scope && original.kind === entry.kind && original.target === entry.target;
    run(async () => {
      try { await putDraft(entry); }
      catch (error) { if (!queued.current && pending.current?.latest === entry) queued.current = entry; throw error; }
      if (original && replacesOriginal) {
        if (adopted.current === original) adopted.current = null;
        await removeDraft(original.scope, original.id, original.updatedAt);
      }
    });
  }

  function discard() {
    const current = pending.current;
    if (!current) return;
    clearTimeout(debounced.current);
    clearTimeout(maximum.current);
    debounced.current = maximum.current = undefined;
    pending.current = queued.current = null;
    const original = adopted.current;
    const discardsOriginal = original?.scope === current.scope && original.target === current.latest.target &&
      original.kind === current.latest.kind;
    if (discardsOriginal) adopted.current = null;
    run(async () => {
      await removeDraft(current.scope, current.id);
      if (original && discardsOriginal) await removeDraft(original.scope, original.id, original.updatedAt);
    });
  }

  const serialized = input ? JSON.stringify(input) : input;
  useEffect(() => {
    // A password challenge hides the existing editor. Keep its draft identity until it leaves this target.
    if (!scope) { flush(); return; }
    if (!target) { flush(); pending.current = null; return; }
    if (pending.current && (pending.current.target !== target || pending.current.scope !== scope)) {
      flush(); pending.current = null;
    }
    if (serialized === undefined) return;
    if (serialized === null) { discard(); return; }
    const id = pending.current?.id ?? draftId();
    const entry = { ...(JSON.parse(serialized) as DraftInput), scope, id, updatedAt: Date.now() };
    pending.current = { scope, target, id, latest: entry };
    queued.current = entry;
    clearTimeout(debounced.current);
    debounced.current = setTimeout(flush, 300);
    maximum.current ??= setTimeout(flush, 1000);
    // Start the pending write before a close prompt can tear down the renderer.
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  // The serialized input represents the complete editing snapshot.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, target, serialized]);

  useEffect(() => {
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    const beforeDesktopClose = (event: Event) => {
      const pending = (event as CustomEvent<Promise<boolean>[]>).detail;
      if (!Array.isArray(pending)) return;
      flush();
      pending.push(work.current.then(() => !lastFailure.current && !queued.current));
    };
    if (window.studyLogDrafts) window.addEventListener("study-log:flush-drafts", beforeDesktopClose);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("study-log:flush-drafts", beforeDesktopClose);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", flush);
      flush();
    };
    // All callbacks operate on refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const whenSettled = useCallback(() => work.current, []);
  return {
    discard, whenSettled,
    adopt: (draft: LocalDraft) => { adopted.current = draft; },
    saveAs: (input: DraftInput) => {
      const previous = pending.current;
      if (!previous) return;
      const entry = { ...input, scope: previous.scope, id: previous.id, updatedAt: Date.now() };
      const original = adopted.current;
      if (original && original.scope === previous.scope && original.target === previous.latest.target &&
          original.kind === input.kind) adopted.current = { ...original, target: input.target };
      pending.current = { scope: previous.scope, id: previous.id, target: input.target, latest: entry };
      queued.current = entry;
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
    readDrafts(scope).then(items => {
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
    const items = await readDrafts(scope);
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
