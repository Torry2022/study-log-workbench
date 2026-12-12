"use client";

import { workspaceShortcutBlocked } from "@/lib/workspace-shortcuts";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FeedbackMessage } from "@/components/AppFeedback";
import type { ConfirmationOptions } from "@/components/ConfirmDialog";
import { ApiRequestError, requestJson } from "@/lib/client-http";
import { clientUuid } from "@/lib/client-uuid";
import { deleteSavedNote, saveNote, type NoteWrite } from "@/lib/note-writes";
import { buildFacets, draftFingerprint, emptyDraft, filterNotes, mergeSavedNote, noteToDraft, parseSources, parseTags, type NoteDraft } from "@/lib/notes-view";
import type { StudyNote, StudyNotesPayload } from "@/lib/notes-types";
import { compareNoteUpdates } from "@/lib/note-order";
import { useNotesInsertion } from "./use-notes-insertion";
import { useDraftCapture, useSavedDrafts } from "./use-draft-recovery";
import type { LocalDraft } from "@/lib/local-drafts";

interface Options {
  active: boolean; visible: boolean; scope: string;
  routeNoteId?: string; routeToken?: number;
  onFeedback: (feedback: FeedbackMessage) => void;
  onConfirm: (options: ConfirmationOptions) => Promise<boolean>;
}
export type NotesController = ReturnType<typeof useNotes>;

export function useNotes({ active, visible, scope, routeNoteId = "", routeToken = 0, onFeedback, onConfirm }: Options) {
  const [notes, setNotes] = useState<StudyNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  useEffect(() => {
    if (!error || conflict) return;
    onFeedback({ message: error, tone: "error" });
    setError("");
  }, [error, conflict, onFeedback]);
  const [saving, setSaving] = useState(false);
  const [editingNewDraft, setEditingNewDraft] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<NoteDraft>(emptyDraft);
  const current = useRef(draft);
  const baseline = useRef(draftFingerprint(draft));
  const editor = useRef(false);
  const [revision, setRevision] = useState(0);
  const generation = useRef(0);
  const pendingWrite = useRef<NoteWrite | null>(null);
  const reading = useRef<AbortController | null>(null);
  const writing = useRef<AbortController | null>(null);
  const confirming = useRef(false);
  const live = useRef({ active, visible, onConfirm }); live.current = { active, visible, onConfirm };
  const listScroll = useRef(0);
  const [yearFilter, setYearFilter] = useState("all");
  const [tagFilter, setTagFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [focusedNoteId, setFocusedNoteId] = useState("");
  const [focusRevision, setFocusRevision] = useState(0);
  const handledRoute = useRef("");
  const insertions = useNotesInsertion({ active: active && visible && editorOpen, revision, saving,
    getDraft: () => current.current, getRevision: () => generation.current, updateDraft });
  const dirty = editorOpen && draftFingerprint(draft) !== baseline.current;
  const capture = useDraftCapture(active ? scope : "", editorOpen ? draft.id || "new:" + revision : "", dirty ? {
    kind: "note", target: draft.id, label: draft.title.trim() || "未命名随记", baseVersion: draft.baseVersion, body: JSON.stringify({ draft, baseline: baseline.current })
  } : null, () => setError("本机暂存失败，请及时保存当前随记"));
  const { newNotes: newNoteDrafts, readTarget } = useSavedDrafts(active ? scope : "", visible && !editorOpen, capture.whenSettled);
  const busy = saving || insertions.busy;
  function isBusy() { return Boolean(writing.current) || confirming.current || insertions.isBusy(); }
  function updateDraft(patch: Partial<NoteDraft>) {
    insertions.track(patch);
    current.current = { ...current.current, ...patch }; setDraft(current.current);
  }
  function setEditor(next: NoteDraft, open: boolean, restoredNewNote = false) {
    pendingWrite.current = null;
    if (open && !next.id && !next.clientId) next = { ...next, clientId: clientUuid() };
    setEditingNewDraft(restoredNewNote);
    insertions.cancelUpload();
    generation.current++; setRevision(generation.current);
    current.current = next; baseline.current = draftFingerprint(next); editor.current = open;
    setDraft(next); setEditorOpen(open); setConflict(false); setError("");
  }
  const reload = useCallback(async (): Promise<StudyNotesPayload | null> => {
    if (!live.current.active || writing.current) return null;
    reading.current?.abort(); const controller = new AbortController(); reading.current = controller;
    setLoading(true); setLoadError("");
    try {
      const payload = await requestJson<StudyNotesPayload>("/api/notes", { signal: controller.signal });
      if (controller.signal.aborted || !live.current.active) return null;
      setNotes(payload.notes); setLoaded(true); return payload;
    } catch (failure) {
      if (!controller.signal.aborted && live.current.active) setLoadError(failure instanceof Error ? failure.message : "加载随记失败");
      return null;
    } finally {
      if (reading.current === controller) reading.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active && visible) void reload();
    return () => {
      reading.current?.abort(); writing.current?.abort(); writing.current = null;
      confirming.current = false; setSaving(false);
    };
  }, [active, visible, reload]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    if (!active || !visible || !editorOpen) return;
    const save = (event: KeyboardEvent) => {
      if (workspaceShortcutBlocked(event) || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
      event.preventDefault(); void saveDraft();
    };
    window.addEventListener("keydown", save); return () => window.removeEventListener("keydown", save);
  });

  async function confirmDiscard(message = "当前随记有未保存修改，是否放弃？", discard = true) {
    if (!live.current.active || confirming.current) return false;
    if (writing.current) { setError("请等待当前随记操作完成后再离开。"); return false; }
    if (!editor.current || (draftFingerprint(current.current) === baseline.current && !insertions.isBusy())) return true;
    confirming.current = true;
    const token = generation.current;
    try {
      const result = await live.current.onConfirm({ title: "放弃未保存修改？", message: insertions.isBusy() ? `${message} 正在上传的图片将取消插入。` : message, confirmLabel: "放弃", tone: "danger" });
      if (!result || !live.current.active || token !== generation.current) return false;
      if (discard) capture.discard();
      return true;
    } finally { confirming.current = false; }
  }
  async function beforeLeave() {
    if (!(await confirmDiscard())) return false;
    if (editor.current) setEditor(emptyDraft(), false);
    return true;
  }
  function restoreListScroll() {
    const top = listScroll.current;
    requestAnimationFrame(() => requestAnimationFrame(() => { if (live.current.active && live.current.visible && !editor.current) window.scrollTo({ top, behavior: "auto" }); }));
  }
  async function openNew() {
    if (!(await confirmDiscard())) return false;
    listScroll.current = window.scrollY; setEditor(emptyDraft(), true);
    requestAnimationFrame(() => { if (live.current.active && live.current.visible) { window.scrollTo({ top: 0, behavior: "auto" }); insertions.bodyRef.current?.focus(); } });
    return true;
  }
  async function openEdit(note: StudyNote) {
    if (editor.current && current.current.id === note.id) return true;
    if (!(await confirmDiscard())) return false;
    const token = generation.current;
    try {
      const saved = await readTarget("note", note.id);
      if (token !== generation.current || !live.current.active || !live.current.visible) return false;
      if (saved) return openSavedDraft(saved, note);
    } catch {
      setError("无法读取本机随记草稿");
      return false;
    }
    listScroll.current = window.scrollY; setEditor(noteToDraft(note), true);
    requestAnimationFrame(() => { if (live.current.active && live.current.visible) window.scrollTo({ top: 0, behavior: "auto" }); });
    return true;
  }
  async function closeEditor() {
    if (!(await beforeLeave())) return false;
    restoreListScroll(); return true;
  }
  function replaceNote(note: StudyNote) { setNotes(items => [note, ...items.filter(item => item.id !== note.id)].sort(compareNoteUpdates)); }
  async function saveDraft() {
    if (!live.current.active || !live.current.visible || !editor.current || isBusy() || conflict) return false;
    const submitted = { ...current.current }, token = generation.current;
    if (!submitted.body.trim()) { setError("请先填写随记正文"); return false; }
    reading.current?.abort(); setLoading(false);
    const controller = new AbortController(); writing.current = controller;
    setSaving(true); setError("");
    try {
      const payload = { id: submitted.id || undefined, clientId: submitted.id ? undefined : submitted.clientId, title: submitted.title, body: submitted.body, insight: submitted.insight,
        sources: parseSources(submitted.sourcesText), tags: parseTags(submitted.tagsText), recordedAt: submitted.recordedAt, baseVersion: submitted.baseVersion };
      const { note, keepChanges } = await saveNote(payload, pendingWrite, controller.signal);
      if (controller.signal.aborted || token !== generation.current || !live.current.active) return false;
      replaceNote(note);
      const merged = mergeSavedNote(submitted, current.current, note, keepChanges);
      if (merged.keepEditor) {
        capture.saveAs({ kind: "note", target: merged.draft.id, label: merged.draft.title.trim() || "未命名随记",
          baseVersion: merged.draft.baseVersion, body: JSON.stringify({ draft: merged.draft, baseline: merged.baseline }) });
        current.current = merged.draft; baseline.current = merged.baseline; setDraft(merged.draft);
        onFeedback({ message: "已保存提交时的内容，后续修改仍在编辑器中。", tone: "success" });
      } else { capture.discard(); setEditor(emptyDraft(), false); restoreListScroll(); onFeedback({ message: submitted.id ? "随记已更新" : "随记已保存", tone: "success" }); }
      return true;
    } catch (failure) {
      if (!controller.signal.aborted && live.current.active) {
        setError(failure instanceof Error ? failure.message : "保存随记失败，请重试");
        setConflict(Boolean(submitted.id) && failure instanceof ApiRequestError && failure.status === 409);
      }
      return false;
    } finally { if (writing.current === controller) { writing.current = null; setSaving(false); } }
  }
  async function reloadDraft() {
    if (!editor.current || !current.current.id || !(await confirmDiscard("重新读取会放弃当前草稿，请先保留需要的内容。是否继续？", false))) return;
    const id = current.current.id, token = generation.current, before = current.current;
    const payload = await reload();
    if (!payload || token !== generation.current || !live.current.active) return;
    const note = payload.notes.find(item => item.id === id);
    if (!note) { setError("该随记已被删除，当前草稿已保留。"); return; }
    if (current.current !== before) { setError("重新读取期间内容有改动，当前草稿已保留。"); return; }
    capture.discard();
    setEditor(noteToDraft(note), true);
  }
  async function deleteNote(note: StudyNote) {
    if (!live.current.active || isBusy() || confirming.current) return false;
    confirming.current = true;
    const token = generation.current;
    let accepted = false;
    try { accepted = await live.current.onConfirm({ title: "删除这条随记？", message: "删除后可从写入前备份中恢复。", confirmLabel: "删除", tone: "danger" }); }
    finally { confirming.current = false; }
    if (!accepted || !live.current.active || token !== generation.current || isBusy()) return false;
    reading.current?.abort(); setLoading(false);
    const controller = new AbortController(); writing.current = controller; setSaving(true); setError("");
    try {
      await deleteSavedNote(note, controller.signal);
      if (controller.signal.aborted || !live.current.active) return false;
      setNotes(items => items.filter(item => item.id !== note.id));
      if (current.current.id === note.id) { capture.discard(); setEditor(emptyDraft(), false); }
      onFeedback({ message: "随记已删除", tone: "success" }); return true;
    } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "删除随记失败，请重试"); return false; }
    finally { if (writing.current === controller) { writing.current = null; setSaving(false); } }
  }

  useEffect(() => {
    const route = `${routeNoteId}:${routeToken}`;
    if (!active || !visible || !loaded || loading || loadError || (reading.current && !reading.current.signal.aborted) || !routeNoteId || handledRoute.current === route) return;
    handledRoute.current = route;
    let cancelled = false;
    void (async () => {
      if (!notes.some(note => note.id === routeNoteId)) { setError("链接中的随记不存在或不可访问"); return; }
      if (!(await confirmDiscard()) || cancelled) return;
      if (editor.current) setEditor(emptyDraft(), false);
      if (!filterNotes(notes, yearFilter, tagFilter, submittedQuery).some(note => note.id === routeNoteId)) {
        setYearFilter("all"); setTagFilter("all"); setQuery(""); setSubmittedQuery("");
      }
      setExpandedIds(items => new Set(items).add(routeNoteId)); setFocusedNoteId(routeNoteId); setFocusRevision(value => value + 1);
    })();
    return () => { cancelled = true; };
    // Each accepted incoming route is handled once; refreshes must not close drafts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, visible, loaded, loading, loadError, routeNoteId, routeToken]);

  function recover(savedDraft: LocalDraft, original?: StudyNote) {
    const data = JSON.parse(savedDraft.body) as { draft: NoteDraft; baseline: string };
    if (data.draft.id !== savedDraft.target) throw Error("随记草稿无法读取");
    capture.adopt(savedDraft);
    setEditor(data.draft, true, !savedDraft.target);
    baseline.current = original ? draftFingerprint(noteToDraft(original)) : data.baseline;
    if (data.draft.id && (!original || original.version !== savedDraft.baseVersion)) {
      setConflict(true); setError("原随记已有变化，本机草稿已保留");
    }
  }

  function openSavedDraft(saved: LocalDraft, note?: StudyNote) {
    if (saved.scope !== scope || !live.current.active || !live.current.visible) return false;
    try {
      listScroll.current = window.scrollY;
      recover(saved, note);
      window.scrollTo({ top: 0, behavior: "auto" });
      return true;
    } catch {
      setError("无法读取这份随记草稿");
      return false;
    }
  }

  const years = useMemo(() => buildFacets(notes, "year"), [notes]);
  const tags = useMemo(() => buildFacets(notes, "tags"), [notes]);
  const visibleNotes = useMemo(() => filterNotes(notes, yearFilter, tagFilter, submittedQuery), [notes, yearFilter, tagFilter, submittedQuery]);
  return { active, visible, notes, visibleNotes, years, tags, loaded, loading, loadError, error, conflict,
    saving, busy, dirty, editorOpen, editingNewDraft, draft, revision, insertions, yearFilter, tagFilter, query, submittedQuery,
    setYearFilter, setTagFilter, setQuery, submitSearch: () => setSubmittedQuery(query.trim()),
    clearSearch: () => { setQuery(""); setSubmittedQuery(""); }, clearFilters: () => { setYearFilter("all"); setTagFilter("all"); },
    expandedIds, focusedNoteId, focusRevision, toggleExpanded: (id: string) => setExpandedIds(items => { const next = new Set(items); if (next.has(id)) next.delete(id); else next.add(id); return next; }),
    newNoteDrafts, openSavedDraft, reload, reloadNotes: reload, beforeLeave, openNew, openEdit, closeEditor, updateDraft, saveDraft, deleteNote, reloadDraft, recover };
}
