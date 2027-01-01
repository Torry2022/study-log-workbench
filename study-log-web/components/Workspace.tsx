"use client";

import { InlineStatus, ConfirmDialog, AppFeedback, useFeedback } from "@study-log/ui";

import { useCallback, useEffect, useRef, useState } from "react";
import { EditorView } from "@codemirror/view";
import { CircleAlert } from "lucide-react";
import { useSession } from "./AuthGate";
import { closeDesktopWindow } from "@/lib/desktop-client";
import { WorkspaceChrome } from "./WorkspaceChrome";
import { LogReader } from "./LogReader";
import { useReferenceTarget } from "./ReferenceTarget";
import type { ReadingOrigin } from "@/lib/reading-visit";
import { locateSearchHits } from "@/lib/search-reading";
import { AiSettingsAction } from "./FeatureAvailability";
import { useLogWorkspace } from "@/hooks/use-log-workspace";
import { useTheme } from "@study-log/ui";
import { useLogDraft } from "@/hooks/use-log-draft";
import { LogReviewDialog } from "@/components/LogReviewDialog";
import { useConfirmation } from "@/hooks/use-confirmation";
import { DraftRecoveryDialog } from "./DraftRecoveryDialog";
import { useDraftRecovery, useLogDraftOnEntry } from "@/hooks/use-draft-recovery";
import { workspaceStorageKey } from "@/lib/client-workspace";
import type { LocalDraft } from "@/lib/local-drafts";
import type { StudyNotesPayload } from "@/lib/notes-types";
import { BackupDialog } from "./BackupDialog";
import { requestJson, requestLogJson } from "@/lib/client-http";
import type { DayEntry } from "@/lib/types";
import { recordDiagnostic } from "@/lib/diagnostics";
import type { SearchSelection } from "./SearchBox";
import { clearSearchSessionHistory } from "@/hooks/use-search-history";
import { useFavorites } from "@/hooks/use-favorites";
import { FavoritesModule } from "./FavoritesModule";
import { FavoritesNavigation } from "./FavoritesNavigation";
import { useStats } from "@/hooks/use-stats";
import { useNotes } from "@/hooks/use-notes";
import { StudyStatsPage, StatsNavigation } from "./StudyStatsPage";
import { NotesModule } from "./NotesModule";
import { NotesNavigation } from "./NotesNavigation";
import { ExportMenu } from "./ExportMenu";
import { useExport } from "@/hooks/use-export";
import { useAiToolConfiguration } from "@/hooks/use-ai-tool-configuration";
import { useWriting } from "@/hooks/use-writing";
import { WritingPanel } from "./WritingPanel";
import { useHighlighting } from "@/hooks/use-highlighting";
import { HighlightPanel } from "./HighlightPanel";
import { HighlightReviewDialog } from "./HighlightReviewDialog";
import { useNoteCandidates } from "@/hooks/use-note-candidates";
import { NoteCandidateExtractor } from "./NoteCandidateExtractor";
import { useRag } from "@/hooks/use-rag";
import { useAnswerLocation } from "./AnswerLocation";
import { answerSection, type AnswerHit } from "@/lib/answer-location";
import { RagWorkspace } from "./RagWorkspace";
import { RagHistorySidebar } from "./RagHistorySidebar";
import type { RagCitation } from "@/lib/rag-types";
import { BarChart3, CalendarDays, Lightbulb, Plus, Star, Tag, Tags, WandSparkles } from "lucide-react";
import type { InternalLinkTarget } from "./MarkdownPreview";
import { buildMarkdownOutline } from "@/lib/markdown-outline";
import { assertEditableDayBody, toEditableDayBody } from "@/lib/day-content";
import type { StatsTarget } from "@/lib/stats-types";
import type { WorkspaceMode } from "./LogReader";
import "@/app/editing-workspace.css";
import { workspaceShortcutBlocked } from "@/lib/workspace-shortcuts";
import { useWorkspaceTransition } from "@/hooks/use-workspace-transition";
import { todayInShanghai } from "@/lib/study-date";
import { GettingStartedDialog } from "./GettingStartedDialog";
import { ServiceInformationDialog } from "./ServiceInformationDialog";

export function Workspace() {
  const { active, hosted, instanceId, onboardingPending, finishOnboarding, logout } = useSession();
  const draftScope = !active ? "" : hosted ? workspaceStorageKey("hosted") : instanceId ? "instance:" + instanceId : "";
  const [draftStorageError, setDraftStorageError] = useState(false);
  const scopeRef = useRef(draftScope);
  scopeRef.current = draftScope;
  const [guideOpen, setGuideOpen] = useState(false), [serviceInformationOpen, setServiceInformationOpen] = useState(false);
  const guidePresented = useRef(false);
  const beforeLeave = useRef<() => Promise<boolean>>(async () => true);
  const { runTransition, completeTransition, cancelTransition } = useWorkspaceTransition();
  const logs = useLogWorkspace(active, beforeLeave, runTransition);
  useEffect(() => {
    if (active && hosted && onboardingPending && !logs.loading && !logs.navigationLoading && !logs.monthsLoading &&
        (logs.day || logs.error || !logs.months.length) && !guidePresented.current) {
      guidePresented.current = true;
      setGuideOpen(true);
    }
  }, [active, hosted, onboardingPending, logs.loading, logs.navigationLoading, logs.monthsLoading, logs.day, logs.error, logs.months.length]);
  const { confirmation, confirm, resolveConfirmation, confirmLogLeave } = useConfirmation();
  const [feedback, setFeedback] = useFeedback();
  const rag = useRag({ active, hosted, visible: logs.selection.view === "qa", routeSessionId: logs.selection.sessionId, routeToken: logs.navigationRevision, onConfirm: confirm, onFeedback: setFeedback, onRoute: logs.replaceRagSession });
  const recovery = useDraftRecovery(draftScope, active && !onboardingPending && !logs.monthsLoading && !logs.navigationLoading && !logs.loading);
  useEffect(() => {
    if (!active || !hosted) return;
    function dismissInvite() {
      const url = new URL(window.location.href);
      const params = new URLSearchParams(url.hash.slice(1));
      if (!params.has("invite")) return;
      params.delete("invite");
      url.hash = params.toString();
      window.history.replaceState(window.history.state, "", url);
      setFeedback({ tone: "info", message: "你已登录。邀请仅用于注册新账号，本次未使用。",
        action: { label: "知道了", onClick: () => setFeedback(null) } });
    }
    dismissInvite();
    window.addEventListener("hashchange", dismissInvite);
    return () => window.removeEventListener("hashchange", dismissInvite);
  }, [active, hosted, setFeedback]);
  const notes = useNotes({ active, onFeedback: setFeedback, scope: draftScope, visible: logs.selection.view === "notes", onConfirm: confirm, routeNoteId: logs.selection.noteId, routeToken: logs.navigationRevision });
  const extraction = useNoteCandidates({ active, visible: logs.selection.view === "notes", tags: notes.tags, onConfirm: confirm, onSaved: async () => { notes.clearFilters(); notes.clearSearch(); await notes.reload(); } });
  const notesWithExtraction = { ...notes, openNew: async () => { if (!(await extraction.beforeLeave())) return false; return notes.openNew(); } };
  const stats = useStats({ active, visible: logs.selection.view === "stats", onConfirm: confirm, routeMonth: logs.selection.statsMonth, onRouteMonthChange: logs.selectStatsMonth, onDefaultMonth: logs.replaceDefaultStatsMonth });
  const favorites = useFavorites(active);
  const acceptSaved = useCallback((day: DayEntry) => { logs.acceptSaved(day); void favorites.reload(); }, [logs.acceptSaved, favorites.reload]);
  const editorView = useRef<EditorView | null>(null);
  const draft = useLogDraft(logs.day, active, acceptSaved, draftScope, line => {
    const view = editorView.current;
    if (!view?.dom.isConnected || view.dom.closest("[hidden],[inert],[aria-hidden=true]") || view.composing || line > view.state.doc.lines) return;
    const anchor = view.state.doc.line(line).from;
    view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: "center" }) });
    view.focus();
  });

  const logView = logs.selection.view === "log";
  const exporting = useExport({ active, contextKey: logs.selection.view, date: logs.selection.date, logDirty: draft.dirty, notesDirty: notes.dirty, onConfirm: confirm });
  const [mode, setMode] = useState<WorkspaceMode>(() => (typeof window !== "undefined" && window.__studyLogReload?.active
    ? window.__studyLogReload.snapshot.mode : "preview") as WorkspaceMode);
  useEffect(() => {
    if (recovery.drafts.length && !draft.dirty) setMode("preview");
  }, [recovery.drafts.length, draft.dirty]);
  useLogDraftOnEntry(draftScope, active && recovery.settled && logs.selection.view === "log" && mode !== "preview" &&
    logs.day && logs.day.date === draft.draft?.date ? logs.day.date : "", draft.dirty, draft.whenSettled,
    async saved => { if (logs.day) await draft.recover(logs.day, saved); }, () => setDraftStorageError(true));
  const changeMode = useCallback((next: WorkspaceMode) => {
    if (next !== mode) runTransition("log-mode", () => setMode(next), { waitForReady: true });
  }, [mode, runTransition]);
  async function continueDraft(saved: LocalDraft) {
    if (saved.scope !== scopeRef.current) return false;
    if (saved.kind === "log") {
      const { day } = await requestLogJson<{ day: DayEntry }>(`/api/logs/day?date=${encodeURIComponent(saved.target)}`);
      if (saved.scope !== scopeRef.current || !hosted && day.instanceId !== instanceId ||
          !(await logs.selectDate(day.date)) || saved.scope !== scopeRef.current) return false;
      await draft.recover(day, saved);
      setMode("source"); setReading(false);
    } else {
      const data = saved.target ? await requestJson<StudyNotesPayload>("/api/notes") : undefined;
      if (saved.scope !== scopeRef.current || !(await logs.selectNote("")) || saved.scope !== scopeRef.current) return false;
      notes.recover(saved, data?.notes.find(note => note.id === saved.target));
    }
    recovery.dismiss();
    return true;
  }
  const [dayQuery, setDayQuery] = useState("");
  const [openAiRequest, setOpenAiRequest] = useState(0);
  const dayNeedle = dayQuery.trim().toLocaleLowerCase();
  const visibleDays = dayNeedle ? logs.days.filter(day => `${day.date} ${day.headings.join(" ")}`.toLocaleLowerCase().includes(dayNeedle)) : logs.days;
  const dayIndex = visibleDays.findIndex(day => day.date === logs.selection.date);
  const { theme, preference, chooseTheme } = useTheme();
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 1023px)");
    const leaveDesktopReading = () => { if (mobile.matches) setReading(false); };
    leaveDesktopReading(); mobile.addEventListener("change", leaveDesktopReading);
    return () => mobile.removeEventListener("change", leaveDesktopReading);
  }, []);
  const [sessionError, setSessionError] = useState("");
  const [backupOpen, setBackupOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [operationError, setOperationError] = useState("");
  const [navigationError, setNavigationError] = useState("");
  const evidence = useAnswerLocation(active && logs.selection.view === "qa");
  const [answerHit, setAnswerHit] = useState<AnswerHit | null>(null);
  const targets = useReferenceTarget(active, logs.navigationRevision, confirm);
  const pendingStatsLocation = useRef<{ date: string; heading: string } | null>(null);
  function closeGuide() {
    setGuideOpen(false);
    if (onboardingPending) void finishOnboarding().catch(() => setFeedback({ message: "未能保存引导进度，下次打开工作台时可能再次显示引导。", tone: "error" }));
  }
  const statsHeadingLocated = useCallback((date: string, heading: string, found: boolean) => {
    const target = pendingStatsLocation.current;
    if (!target || target.date !== date || target.heading !== heading) return;
    pendingStatsLocation.current = null;
    if (found) setFeedback({ message: "已定位到小节", tone: "success" });
  }, []);
  const [inspectorTab, setInspectorTab] = useState<"writing" | "highlighting">("writing");
  const logTools = useAiToolConfiguration(active && logView);
  const writing = useWriting({ logTools, active, visible: logView, date: logs.selection.date, onConfirm: confirm, onApply: async (date, content) => {
    if (!active || !logView || draft.busy || deleting || backupOpen || logs.loading || draft.draft?.date !== date || logs.selection.date !== date) return false;
    const body = draft.draft.body ? `${draft.draft.body}\n\n${content}` : content;
    assertEditableDayBody(body);
    draft.replaceBody(body); setMode("source"); setReading(false); return true;
  } });
  const highlighting = useHighlighting({ logTools, active, visible: logView, date: logs.selection.date, content: draft.draft?.date === logs.selection.date ? draft.draft.body : "", onApply: async (date, original, content) => {
    if (!active || !logView || draft.busy || deleting || backupOpen || logs.loading || draft.draft?.date !== date || logs.selection.date !== date || draft.draft.body !== original) return false;
    assertEditableDayBody(content);
    draft.replaceBody(content); setMode("source"); setReading(false); return true;
  } });
  const navigationState = useRef({ active, revision: logs.navigationRevision });
  navigationState.current = { active, revision: logs.navigationRevision };
  const sourceNavigation = useRef(0);
  const [searchSelection, setSearchSelection] = useState<SearchSelection | null>(null);
  logs.returnError.current = setNavigationError;
  logs.restoreReader.current = point => {
    setNavigationError("");
    setSearchSelection(point?.search ?? null);
    setReading(Boolean(point?.reading && !window.matchMedia("(max-width: 1023px)").matches));
    if (point) setMode(point.mode);
  };
  const clearSearch = useCallback(() => setSearchSelection(null), []);
  const searchLocated = useCallback((found: boolean) => {
    recordDiagnostic(found ? "navigation.found" : "navigation.missing", { operation: "search" });
    const message = found ? "已定位到搜索关键词" :
      logs.day?.exists === false ? "未找到这篇日志，请重新搜索" : "日志内容已变化，无法确定原位置，请重新搜索";
    setFeedback({ message, tone: found ? "success" : "warning" });
  }, [logs.day?.exists, setFeedback]);
  const selectDate = useCallback(async (date: string, heading = "") => {
    const accepted = await logs.selectDate(date, heading);
    if (accepted) setSearchSelection(null);
    return accepted;
  }, [logs.selectDate]);
  const openLog = () => { void logs.selectView("log").then(accepted => { if (accepted) { clearSearch(); setReading(false); } }); };
  const selectSidebarDate = async (date: string, heading = "", headingIndex?: number) => {
    if (!heading) return selectDate(date);
    const attempt = ++sourceNavigation.current, revision = navigationState.current.revision;
    setNavigationError("");
    try {
      const { day } = await requestLogJson<{ day: DayEntry }>(`/api/logs/day?date=${encodeURIComponent(date)}`);
      if (attempt !== sourceNavigation.current || !navigationState.current.active || revision !== navigationState.current.revision) return false;
      const target = headingIndex === undefined ? undefined : buildMarkdownOutline(toEditableDayBody(date, day.content)).filter(item => item.level === 3)[headingIndex];
      if (!(await selectDate(date, target?.id || heading))) return false;
      setMode("preview"); setReading(false); setDayQuery(""); return true;
    } catch (error) {
      if (attempt === sourceNavigation.current && navigationState.current.active && revision === navigationState.current.revision && !(error instanceof Error && error.name === "AbortError")) setNavigationError(error instanceof Error ? error.message : "读取日志小节失败");
      return false;
    }
  };
  beforeLeave.current = async () => {
    if (!active) return false;
    if (logs.selection.view === "qa") return rag.beforeLeave();
    if (logs.selection.view === "notes") return await extraction.beforeLeave() && await notes.beforeLeave();
    if (logs.selection.view === "stats") return stats.beforeLeave();
    if (draft.busy || deleting || backupOpen) return false;
    if (!draft.dirty && !writing.dirty && !writing.busy) return true;
    if (draft.dirty && draft.draft) {
      const action = await confirmLogLeave(draft.draft.date, writing.dirty || writing.busy ? "离开将丢弃 AI 材料与生成草稿，并取消进行中的操作。" : undefined);
      if (action === "cancel" || !active) return false;
      if (action === "keep" && !(await draft.ensureStored())) {
        setOperationError("未能暂存最新修改，请留在当前页重试或复制正文。"); return false;
      }
      draft.reset(action === "keep");
      writing.discard();
      return true;
    }
    const accepted = await confirm({ title: "放弃未保存修改？", message: "离开将丢弃 AI 材料与生成草稿，并取消进行中的操作。", confirmLabel: "放弃修改", tone: "danger" });
    if (accepted && active) writing.discard();
    return accepted;
  };
  const confirmDiscardLog = async (reload = false) => {
    if (!active || draft.busy || deleting || backupOpen) return false;
    if (!draft.dirty) return true;
    return confirm({
      title: reload ? "重新读取这篇日志？" : "放弃未保存修改？",
      message: reload ? "重新读取会丢弃当前修改。请先复制需要保留的内容。" : "当前日志的修改将丢失。AI 材料和生成的草稿会保留。",
      confirmLabel: reload ? "重新读取" : "放弃修改", tone: "danger"
    });
  };
  useEffect(() => { if (!active) { resolveConfirmation(false); setBackupOpen(false); } }, [active, resolveConfirmation]);
  useEffect(() => { setOperationError(""); }, [logs.selection.date]);
  useEffect(() => {
    if (!logs.loading || logs.error || !logs.selection.date || logs.day?.date === logs.selection.date) completeTransition();
  }, [completeTransition, logs.day?.date, logs.error, logs.loading, logs.selection.date, logs.selection.view]);
  useEffect(() => {
    if (!active || !logView) return;
    const save = (event: KeyboardEvent) => {
      if (workspaceShortcutBlocked(event) || !(event.ctrlKey || event.metaKey) || event.altKey || event.key.toLowerCase() !== "s") return;
      event.preventDefault(); if (!backupOpen && !deleting && (draft.dirty || (logs.day && !logs.day.exists))) void draft.save();
    };
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, [active, logView, draft.dirty, draft.save, logs.day, backupOpen, deleting]);
  const reload = async () => {
    if (!(await confirmDiscardLog(true))) return;
    if (draft.dirty) await draft.reload();
    else logs.retry();
  };
  const exit = async () => {
    if (closeDesktopWindow()) return;
    if (!(await beforeLeave.current())) return;
    if (!(await rag.confirmExit())) return;
    setSessionError("");
    try { await logout(); clearSearchSessionHistory(); } catch { setSessionError("退出失败，请重试"); }
  };
  function editComparison(value: string, latest?: DayEntry) {
    draft.editComparison(value, latest);
    setOperationError(""); setMode("source"); setReading(false);
  }
  const acceptExternal = (day: DayEntry) => { draft.acceptExternal(day); acceptSaved(day); setOperationError(""); };
  const deleteCurrent = async () => {
    if (!active || draft.busy || deleting || !logs.day?.exists || !draft.draft) return;
    const date = logs.day.date;
    const version = draft.draft.version;
    const { instanceId: originalId, fileName: baseFileName } = logs.day;
    if (!(await confirm({ title: "删除当前日志？", message: draft.dirty ? "当前有未保存修改。删除会移除这一天的日志，如需留存，请先导出当前内容。" : "删除会移除这一天的日志，如需留存，请先导出当前内容。", confirmLabel: "删除", tone: "danger" }))) return;
    setDeleting(true); setOperationError("");
    try {
      const { day } = await requestJson<{ day: DayEntry }>("/api/logs/day", {
        method: "DELETE", body: JSON.stringify({ date, baseVersion: version, instanceId: originalId, baseFileName })
      });
      if (day?.instanceId !== originalId || day.date !== date || day.exists !== false) throw Error("无法确认删除结果，请重新核对日志。");
      draft.acceptExternal(day); logs.acceptDeleted(day); void favorites.reload(); setMode("preview");
    } catch (error) { if (!(error instanceof Error && error.name === "AbortError")) setOperationError(error instanceof Error ? error.message : "删除失败，请重试"); }
    finally { setDeleting(false); }
  };
  async function openSource(from: Exclude<ReadingOrigin, "search">, date: string,
    target: Parameters<typeof targets.resolve>[1], link?: HTMLAnchorElement,
    answer?: { citation: RagCitation; quote?: string }) {
    setNavigationError("");
    try {
      let heading = "";
      let hit: AnswerHit | null = null;
      let renamed = false;
      return await logs.openReference(date, {
        from, link, resolve: async day => {
          const body = draft.draft?.date === date && draft.dirty ? draft.draft.body : undefined;
          if (answer) {
            const content = body ?? toEditableDayBody(date, day.content);
            const result = await evidence.verify(content, date, answer.citation.excerpt, answer.quote, date);
            if (result === undefined) return null;
            if (result) {
              hit = result;
              const section = answerSection(result, buildMarkdownOutline(content));
              renamed = Boolean(target.title && section && section.text !== target.title);
              return section?.id || "";
            }
          }
          const resolved = await targets.resolve(day, target, body, Boolean(answer));
          if (resolved !== null) heading = resolved;
          return resolved;
        }
      }, () => {
        setAnswerHit(hit);
        if (renamed) setFeedback({ tone: "info", message: "小节标题或位置已变化，已按原文定位。" });
        pendingStatsLocation.current = from === "stats" && heading ? { date, heading } : null;
        setMode("preview"); setReading(false); clearSearch();
      });
    } catch (error) {
      if (from === "log") throw error;
      setNavigationError(error instanceof Error ? error.message : "读取来源失败，请重试");
      return false;
    }
  }
  const openStatsEntry = (entry: StatsTarget) => openSource("stats", entry.date,
    "headingIndex" in entry ? { index: entry.headingIndex, title: entry.rawHeading } : { title: "" });
  const openNotesLogTarget = async (target: InternalLinkTarget) => {
    if (!target.date) { setNavigationError("随记中的日志链接需要包含日期。"); return false; }
    return openSource("notes", target.date, { title: target.headingText || "" });
  };
  const openRagCitation = (citation: RagCitation, quote?: string) => openSource("qa", citation.date,
    { title: citation.heading || "" }, undefined, { citation, quote });
  return <><WorkspaceChrome active={active} exporting={exporting} months={logs.months} days={logs.days}
    dayOperationBusy={draft.busy || deleting}
    openAiRequest={openAiRequest}
    moduleSidebar={logs.selection.view === "favorites" ? { title: <><Star size={15} /><span>收藏导航</span></>, label: "收藏导航", icon: <Star size={18} />, filtered: favorites.filters.group !== "all" || favorites.filters.month !== "all", onReset: () => favorites.filter({ group: "all", month: "all" }) }
      : logs.selection.view === "notes" ? { title: <><Lightbulb size={15} /><span>随记导航</span></>, label: "随记导航", icon: <Tag size={18} />, filtered: notes.yearFilter !== "all" || notes.tagFilter !== "all", onReset: notes.clearFilters, railActionBefore: <button className="sidebar-rail-button" type="button" title="新建随记" aria-label="新建随记" disabled={notes.saving} onClick={() => void notesWithExtraction.openNew()}><Plus size={18} /></button> }
      : logs.selection.view === "stats" ? { title: <><BarChart3 size={15} /><span>统计导航</span></>, label: "统计导航", icon: <CalendarDays size={18} />, filtered: Boolean(stats.months[0] && stats.selectedMonth !== stats.months[0].id), onReset: () => { if (stats.months[0]) void stats.changeMonth(stats.months[0].id); }, railAction: <button className="sidebar-rail-button" type="button" title="分类管理" aria-label="分类管理" onClick={stats.showManager}><Tags size={18} /></button> } : undefined}
    ragNavigation={({ collapsed, visible, onCollapse, onExpand, onNavigate }) => <RagHistorySidebar canAsk={rag.canAsk} active={active} visible={logs.selection.view === "qa" && visible} collapsed={collapsed}
      sessions={rag.sessions} activeSessionId={rag.activeSessionId} sessionActivity={rag.sessionActivity} query={rag.query} loading={rag.loading} error={rag.historyError} onRetry={rag.retryHistory}
      onCollapse={onCollapse} onExpand={onExpand} onQueryChange={rag.setQuery} onNew={() => { void rag.newSession().then(accepted => { if (accepted) onNavigate(); }); }}
      onOpen={async id => { const accepted = await logs.selectRagSession(id); if (accepted) onNavigate(); return accepted; }} onRename={rag.rename} onDelete={rag.delete} />}
    inspectorTab={inspectorTab} onInspectorTab={setInspectorTab}
    inspector={inspectorTab === "writing" ? <WritingPanel writing={writing} themeMode={theme} /> : <HighlightPanel highlighting={highlighting} />}
    view={logs.selection.view} onView={async view => { const accepted = await logs.selectView(view); if (accepted) { clearSearch(); setReading(false); if (view === "favorites") void favorites.reload(); } return accepted; }}
    moduleNavigation={(onNavigate, filtersOnly) => logs.selection.view === "favorites" ? <FavoritesNavigation favorites={favorites} active={active} /> : logs.selection.view === "stats" ? <StatsNavigation stats={stats} filtersOnly={filtersOnly} onNavigate={onNavigate} /> : logs.selection.view === "notes" ? <NotesNavigation notes={notesWithExtraction} filtersOnly={filtersOnly} onNavigate={onNavigate} onExport={() => void exporting.run("notes")} exportBusy={exporting.busy} /> : null}
    selectedMonth={logs.selection.month} selectedDate={logs.selection.date} dayQuery={dayQuery} onDayQueryChange={setDayQuery}
    loading={logs.navigationLoading && !logs.reloadContext?.days.length} error={logs.navigationError || sessionError} readingMode={reading && logView}
    monthsLoading={logs.monthsLoading && !logs.reloadContext?.months.length} monthsError={logs.monthsError} creationBlocked={logs.loading || Boolean(logs.error)}
    selectedLogLabel={logs.error ? "日志加载失败" : logs.loading ? "正在加载日志" : logs.selection.date ? logs.day?.headings.join(" / ") || "未命名日志" : "未选择日志"}
    theme={theme} themePreference={preference} onTheme={chooseTheme}
    onMonth={month => { clearSearch(); logs.selectMonth(month); }} onDate={selectSidebarDate} onRetry={logs.retry}
    searchList={logs.visit?.results} onSearchChange={clearSearch}
    onSearchSelect={(result, results) => logs.openReference(result.date, {
      from: "search", results, resolve: async day => {
        const body = draft.dirty && draft.draft?.date === day.date ? draft.draft.body : toEditableDayBody(day.date, day.content);
        if (!locateSearchHits(day.content, body, result)) throw new Error("日志内容已变化，无法确定原位置，请重新搜索");
        return "";
      }
    }, () => {
      setMode("preview"); setReading(false); setSearchSelection(result);
    })}
    onNewQuestion={async () => { if (!(await logs.selectView("qa"))) return false; clearSearch(); setReading(false); return rag.newSession(); }}
    onNewDate={date => { if (logs.loading || logs.error) return; void logs.selectDate(date).then(accepted => { if (accepted) setMode("source"); }); }} onLogout={() => void exit()}
    onOpenGuide={hosted ? () => setGuideOpen(true) : undefined} onServiceInformation={hosted ? () => setServiceInformationOpen(true) : undefined}>
    <AppFeedback feedback={exporting.status || exporting.error || exporting.busy ? {
      message: exporting.error || exporting.status || "正在准备导出…",
      tone: exporting.error ? "error" : exporting.status ? "warning" : "info",
      action: exporting.busy ? { label: "取消导出", onClick: exporting.cancel } : undefined
    } : navigationError ? { message: navigationError, tone: "error" } : feedback}
      onDismiss={() => {
        if (exporting.status || exporting.error) exporting.dismiss();
        else if (navigationError) setNavigationError("");
        else setFeedback(null);
      }} />
    <div className="workspace-view" hidden={logs.selection.view !== "qa"}>
      <RagWorkspace modelPicker={hosted && rag.configured ? rag.platform : undefined} history={rag.history} noLogs={!logs.navigationLoading && !logs.navigationError && !logs.months.length} onOpenLog={openLog} active={active} visible={logs.selection.view === "qa"} disabled={!rag.configured || rag.saving || rag.submissionBlocked || Boolean(rag.saveError)} answerActionBusy={rag.saving} messages={rag.messages} initializing={rag.initializing}
        messageTimes={rag.messageTimes} questionEditing={rag.questionEditing} editableQuestionIds={rag.editableQuestionIds} questionEdit={rag.questionEdit}
        historyUnavailable={Boolean(rag.error)}
        onBeginQuestionEdit={rag.beginQuestionEdit} onQuestionEditChange={rag.changeQuestionEdit} onCancelQuestionEdit={rag.cancelQuestionEdit}
        onSendQuestionEdit={() => void rag.sendQuestionEdit()}
        feedback={<>
          <InlineStatus show={Boolean(rag.taskConnectionError)}><div className="rag-message-state error rag-navigation-error" role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{rag.taskConnectionError}</span><button type="button" onClick={rag.retryTaskConnection}>重试连接</button></div></InlineStatus>
          <InlineStatus show={Boolean(rag.error && !rag.questionEdit?.orphaned)}><div className="rag-message-state error rag-navigation-error" role="alert"><CircleAlert size={15} aria-hidden="true" /><span>{rag.error}</span><button type="button" disabled={!active || rag.initializing || (rag.saving || rag.generating) && rag.activeSessionId === logs.selection.sessionId} onClick={() => void rag.reloadSession()}>重试</button>{!rag.questionEdit && <button type="button" onClick={rag.clearError}>关闭</button>}</div></InlineStatus>
          <InlineStatus show={Boolean(((!rag.serverTask || rag.savingSelection) && (rag.saveError || rag.saving)))}><div className={`rag-message-state ${rag.saveError ? "error" : "note"} rag-navigation-error`} role={rag.saveError ? "alert" : "status"}>{rag.saveError && <CircleAlert size={15} aria-hidden="true" />}<span>{rag.saveError || "正在保存问答历史…"}</span>{rag.saveError && <>{rag.canRetrySave && <button type="button" disabled={rag.saving || !active} onClick={rag.retrySave}>重试保存</button>}<button type="button" disabled={rag.saving || !active} onClick={() => void rag.reloadSession()}>{rag.savingSelection ? "重新读取会话" : rag.serverTask ? "放弃未保存回答并重新读取" : "放弃本地回答并重新读取"}</button></>}</div></InlineStatus>
        </>}
        availability={rag.canAsk ? undefined : {
          title: rag.setupRequired ? (hosted ? "问答服务暂不可用，请联系管理员" : "问答服务尚未配置") :
            rag.configurationError ? "问答服务暂不可用" : rag.taskConnectionError ? "无法连接问答服务" :
            hosted && !rag.platform.loading ? rag.platform.issue : "",
          description: rag.setupRequired && !hosted ? "提问需要模型和日志检索服务。已有问答仍可查看。" : "已有问答仍可查看。",
          actions: !rag.configured && <>
            {rag.setupRequired && !hosted && <AiSettingsAction aiSettings={rag.aiSettings} className="button secondary" />}
            <button type="button" className="button secondary" onClick={() => void rag.refreshConfiguration()}>重新检查</button>
          </>
        }}
        question={rag.question} stage={rag.stage} generating={rag.generating} themeMode={theme} answerMode={rag.answerMode} focusRequestToken={rag.focusToken} sessionNavigationToken={rag.navigationToken} answerStartToken={rag.answerStartToken}
        onQuestionChange={rag.setQuestion} onAnswerModeChange={rag.setAnswerMode} onSubmit={() => void rag.submit()} onStop={rag.stop} viewingPreviousAnswer={rag.viewingPreviousAnswer} onAnswerVersion={rag.selectAnswerVersion} onSaveAnswer={id => void rag.saveAnswer(id)} onDiscardAnswer={id => void rag.discardAnswer(id)} onRegenerate={id => void rag.regenerate(id)} onCitation={(citation, quote) => void openRagCitation(citation, quote)} />
    </div>
    <div className="workspace-view" hidden={!logView}><LogReader answerHit={logs.visit?.from === "qa" ? answerHit : null} onHeadingLocated={statsHeadingLocated} onPositionReady={completeTransition} onCancelTransition={cancelTransition} hasLogs={logs.months.length > 0} active={active && logView} favorites={favorites} exporting={exporting} day={logs.day} date={logs.selection.date} heading={logs.selection.heading}
      reloadContext={logs.reloadContext} reloadNavigation={{ months: logs.months, days: logs.days }}
      onOpenAi={() => setOpenAiRequest(value => value + 1)}
      onOpenFavorites={() => { void logs.selectView("favorites").then(accepted => { if (accepted) { clearSearch(); setReading(false); void favorites.reload(); } }); }}
      navigation={{ previousDate: dayIndex > 0 ? visibleDays[dayIndex - 1].date : null, nextDate: dayIndex >= 0 ? visibleDays[dayIndex + 1]?.date || null : null, showAdjacent: true,
        from: logs.visit?.from }}
      captureReader={logs.captureReader} restored={logs.visit?.reader}
      onOpenLink={(target, link) => openSource("log", target.date || logs.selection.date, { title: target.headingText || "" }, link)}
      scrollTarget={logs.scrollTarget} navigationRevision={logs.navigationRevision} loading={logs.loading} error={logs.error} theme={theme}
      reading={reading} onReading={value => { if (value) setMode("preview"); setReading(value); }} onRetry={logs.retry} onNavigate={selectDate}
      onSearchLocated={searchLocated} onClearSearch={clearSearch}
      search={searchSelection?.date === logs.selection.date ? searchSelection : null}
      editing={{ mode, editorView, composition: draft.composition, onMode: changeMode, documentDate: draft.draft?.date || "", body: draft.draft?.body || "", dirty: draft.dirty,
        busy: draft.busy || deleting, locked: deleting, error: operationError || draft.error, saved: draft.saved, resetRevision: draft.resetRevision,
        onChange: draft.change, onSave: () => { if (!deleting && !backupOpen) void draft.save(); }, onReload: () => void reload(), onDismissError: () => { setOperationError(""); draft.dismissError(); },
        onDiscard: async () => { if (await confirmDiscardLog()) draft.reset(); }, onDelete: () => void deleteCurrent(), onBackups: () => { if (!draft.busy && !deleting) setBackupOpen(true); } }} /></div>
    <div className="workspace-view" hidden={logs.selection.view !== "favorites"}><FavoritesModule onOpenLog={openLog} favorites={favorites} active={active && logs.selection.view === "favorites"} onOpen={(date, id, title) => openSource("favorites", date, { id, title })} /></div>
    <div className="workspace-view" hidden={logs.selection.view !== "stats"}><StudyStatsPage onOpenLog={openLog} stats={stats} onOpenEntry={openStatsEntry} /></div>
    <div className="workspace-view" hidden={logs.selection.view !== "notes"}><NotesModule onOpenLog={openLog} notes={notesWithExtraction} themeMode={theme} onOpenLogTarget={openNotesLogTarget}
      extraction={extraction.open ? <NoteCandidateExtractor extraction={extraction} /> : undefined}
      extractAction={<button type="button" aria-label="AI提取" title="AI提取" className={`button secondary notes-ai-extract${extraction.open ? " active" : ""}`} disabled={!active || notes.busy || extraction.busy === "save"} onClick={async () => { if (extraction.open) await extraction.beforeLeave(); else if (await notes.beforeLeave()) extraction.begin(); }}><WandSparkles size={15} /><span>AI提取</span></button>}
      exportAction={<ExportMenu scopes={[{ scope: "notes", label: "全部随记", disabled: !notes.notes.length }]} onExport={exporting.run} busy={exporting.busy} disabled={!active || !notes.notes.length} />} /></div>
  </WorkspaceChrome>{backupOpen && active && <BackupDialog key={JSON.stringify([draftScope, logs.selection.date])}
    date={logs.selection.date} scope={draftScope} instanceId={logs.day?.instanceId} draft={draft.dirty ? draft.draft?.body : undefined}
    confirm={confirm} onEdit={editComparison} onClose={() => setBackupOpen(false)} onRestored={acceptExternal} />}
    {guideOpen && active && <GettingStartedDialog onClose={closeGuide} onStart={() => { closeGuide(); void logs.selectDate(todayInShanghai()).then(accepted => { if (accepted) { setMode("source"); setReading(false); } }); }} onQuestion={() => { closeGuide(); void logs.selectView("qa"); }} />}
    {serviceInformationOpen && active && <ServiceInformationDialog onClose={() => setServiceInformationOpen(false)} />}
    <HighlightReviewDialog highlighting={highlighting} />
    {(draftStorageError || instanceId === "") && (draft.dirty || notes.dirty) && <InlineStatus show><p className="status-line warning" role="status">本机草稿暂存不可用，请及时保存</p></InlineStatus>}
    {!confirmation && !guideOpen && !serviceInformationOpen && recovery.drafts.length > 0 && <DraftRecoveryDialog drafts={recovery.drafts} onKeep={recovery.dismiss} onDiscard={recovery.discard} onResume={continueDraft} />}
    {evidence.prompt}
    {targets.picker}
    {active && draft.review && draft.draft?.date === draft.review.date && <LogReviewDialog review={draft.review} confirm={confirm} onEdit={editComparison}
      body={draft.draft.body} onClose={draft.closeReview} onConfirmed={day => draft.acceptSubmission(day, draft.review!.submitted)} />}
    {confirmation && active && <ConfirmDialog {...confirmation} onConfirm={() => resolveConfirmation(true)} onCancel={() => resolveConfirmation(false)} />}</>;
}
