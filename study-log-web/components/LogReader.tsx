"use client";

import { InlineStatus } from "@/components/InlineStatus";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import { BookOpen, ChevronLeft, ChevronRight, CornerUpLeft, DatabaseBackup, Edit3, Eye, FileText, LayoutList, Link2, Maximize2, Minimize2, MoreHorizontal, PanelRightOpen, RefreshCw, Save, Star, Trash2, Upload, X } from "lucide-react";
import { MarkdownPreview, type InternalLinkTarget } from "./MarkdownPreview";
import { buildMarkdownOutline } from "@/lib/markdown-outline";
import { toEditableDayBody } from "@/lib/day-content";
import { fitLogToolbar } from "@/lib/log-toolbar-layout";
import { containModalFocus, lockBodyScroll } from "@/hooks/use-dialog-exit";
import type { DayEntry, DaySummary, MonthSummary } from "@/lib/types";
import { LOG_RELOAD_KEY, type LogReloadContext } from "@/lib/log-reload-restore";
import { LogEditor } from "./LogEditor";
import { MarkdownEditMenu } from "./MarkdownEditMenu";
import { applyMarkdownEdit } from "@/lib/editor-commands";
import type { EditorView } from "@codemirror/view";
import { useReadingPosition } from "@/hooks/use-reading-position";
import { useEditorAttachments } from "@/hooks/use-editor-attachments";
import { IMAGE_ACCEPT } from "@/lib/asset-upload-rules";
import { insertAtRange, type InsertionRange } from "@/lib/editor-insertion";
import { InternalLinkDialog } from "./InternalLinkDialog";
import { findInternalLinkHeading } from "@/lib/internal-links";
import { requestLogJson } from "@/lib/client-http";
import type { SearchSelection } from "./SearchBox";
import type { FavoritesController } from "@/hooks/use-favorites";
import type { MarkdownHeading } from "@/lib/markdown-outline";
import { FavoriteGroupDialog } from "./FavoriteGroupDialog";
import { FavoriteRemovePopover, FavoriteSuccessNotice } from "./FavoriteFeedback";
import { ExportMenu } from "./ExportMenu";
import { WorkspaceState } from "./WorkspaceState";
import { AppFeedback } from "./AppFeedback";
import "@/app/feedback.css";
import type { ExportScope } from "@/hooks/use-export";
import "@/app/reader.css";
import { isEditingTarget, workspaceShortcutBlocked } from "@/lib/workspace-shortcuts";
import { useDelayedBusy } from "@/hooks/use-delayed-busy";
import { supportsStableViewTransitions } from "@/hooks/use-workspace-transition";

type ReadingTransition = { finished: Promise<void>; ready?: Promise<void>; skipTransition?: () => void };
type ReadingDocument = Document & { startViewTransition?: (update: () => void) => ReadingTransition };

export type WorkspaceMode = "preview" | "source" | "split";
interface Editing {
  mode: WorkspaceMode; onMode: (value: WorkspaceMode) => void;
  documentDate: string; body: string; dirty: boolean; busy: boolean; saved: boolean; error: string; conflict: boolean;
  resetRevision: number;
  locked: boolean;
  onChange: (value: string) => void; onSave: () => void; onReload: () => void; onDiscard: () => void; onDismissError: () => void;
  onDelete: () => void; onBackups: () => void;
}
interface Props {
  onHeadingLocated?: (date: string, heading: string, found: boolean) => void;
  onPositionReady: () => void;
  onCancelTransition: () => void;
  reloadContext: LogReloadContext | null;
  reloadNavigation: { months: MonthSummary[]; days: DaySummary[] };
  hasLogs: boolean;
  onOpenAi?: () => void;
  onOpenFavorites?: () => void;
  navigation?: {
    previousDate: string | null; nextDate: string | null; showAdjacent: boolean;
    onReturnNotes?: () => void; onReturnRag?: () => void; onReturnStats?: () => void;
  };
  editing: Editing;
  search: SearchSelection | null;
  favorites: FavoritesController;
  exporting: { run: (scope: ExportScope) => Promise<boolean>; busy: boolean };
  active: boolean;
  navigationRevision: number;
  day: DayEntry | null; date: string; heading: string; scrollTarget: number | null;
  loading: boolean; error: string; theme: "light" | "dark"; reading: boolean;
  onReading: (value: boolean) => void; onRetry: () => void;
  onNavigate: (date: string, heading?: string) => Promise<boolean>;
}

export function LogReader({ onHeadingLocated, onPositionReady, onCancelTransition, reloadContext, reloadNavigation, hasLogs, onOpenAi, onOpenFavorites, navigation, editing, search, favorites, exporting, active, navigationRevision, day, date, heading, scrollTarget, loading, error, theme, reading, onReading, onRetry, onNavigate }: Props) {
  useEffect(() => {
    if (!active || editing.mode !== "preview" || editing.busy || loading) return;
    const keydown = (event: KeyboardEvent) => {
      if (workspaceShortcutBlocked(event) || isEditingTarget(event.target) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      if (event.target instanceof Element && event.target.closest('button, a, [role="menu"], [role="listbox"]')) return;
      const previous = ["ArrowLeft", "ArrowUp"].includes(event.key), next = ["ArrowRight", "ArrowDown"].includes(event.key);
      if (!previous && !next) return;
      const target = previous ? navigation?.previousDate : navigation?.nextDate;
      if (target) { event.preventDefault(); void onNavigate(target); }
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [active, editing.mode, editing.busy, loading, navigation?.previousDate, navigation?.nextDate, onNavigate]);
  const hasSettledDay = Boolean(date && day?.date === date && editing.documentDate === date);
  const content = useMemo(() => editing.documentDate === date ? editing.body : day ? toEditableDayBody(day.date, day.content) : "", [editing.documentDate, editing.body, date, day]);
  const showInitialLoading = useDelayedBusy(loading && !hasSettledDay);
  const blockingError = error && !hasSettledDay ? error : "";
  const headings = useMemo(() => buildMarkdownOutline(content), [content]);
  const [outlineOpen, setOutlineOpen] = useState(false);
  const [loadErrorDismissed, setLoadErrorDismissed] = useState(false);
  useEffect(() => setLoadErrorDismissed(false), [error]);
  const [inlineOutlineVisible, setInlineOutlineVisible] = useState(false);
  const [favoriteGroup, setFavoriteGroup] = useState("");
  const [favoriteFeedback, setFavoriteFeedback] = useState<{ id: string; title: string; kind: "added" | "remove"; top: number; left: number } | null>(null);
  const favoriteEpoch = useRef(0);
  useEffect(() => {
    favoriteEpoch.current++;
    setFavoriteGroup(""); setFavoriteFeedback(null);
    return () => { favoriteEpoch.current++; };
  }, [active, date]);
  const favoriteByHeading = useMemo(() => new Map(favorites.favorites.filter(item => item.date === date && item.exists).map(item => [item.resolvedHeadingId, item])), [favorites.favorites, date]);
  async function toggleFavorite(item: MarkdownHeading, button: HTMLButtonElement) {
    if (!active || favorites.busy || editing.dirty) return;
    const rect = button.getBoundingClientRect();
    const point = { top: rect.top + rect.height / 2, left: rect.left - 8 };
    const favorite = favoriteByHeading.get(item.id);
    if (favorite) { setFavoriteFeedback({ ...point, id: favorite.id, title: item.text, kind: "remove" }); return; }
    const epoch = favoriteEpoch.current;
    const saved = await favorites.add({ date, headingText: item.text, headingId: item.id, level: 3 });
    if (saved && epoch === favoriteEpoch.current) setFavoriteFeedback({ ...point, id: saved.id, title: item.text, kind: "added" });
  }
  const [actionsOpen, setActionsOpen] = useState(false);
  const [toolbarMenuOpen, setToolbarMenuOpen] = useState(false);
  const toolbarMenuTrigger = useRef<HTMLButtonElement>(null);
  const actions = useRef<HTMLElement>(null);
  const [activeHeading, setActiveHeading] = useState("");
  const outline = useRef<HTMLElement>(null);
  const inlineOutline = useRef<HTMLElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const editorView = useRef<EditorView | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const [linkSelection, setLinkSelection] = useState<{ view: EditorView; range: InsertionRange; alias: string; document: string } | null>(null);
  const preview = useRef<HTMLElement>(null);
  const previewPane = useRef<HTMLDivElement>(null);
  const restorePending = useRef(false);
  const readingTransitionToken = useRef(0);
  const readingTransition = useRef<ReadingTransition | null>(null);
  const readingFallback = useRef<Animation | null>(null);
  useEffect(() => () => {
    readingTransitionToken.current++;
    readingTransition.current?.skipTransition?.();
    readingTransition.current = null;
    readingFallback.current?.cancel();
    restorePending.current = false;
    document.documentElement.classList.remove("reading-mode-transition");
  }, [active, date]);
  const [linkError, setLinkError] = useState("");
  const [missingHeading, setMissingHeading] = useState(false);
  const [returnPoint, setReturnPoint] = useState<{ date: string; heading: string; mode: WorkspaceMode } | null>(null);
  const returning = useRef(false);
  const linkRequest = useRef(0);
  const currentNavigation = useRef(navigationRevision);
  currentNavigation.current = navigationRevision;
  function headingLandingLine() {
    const element = toolbar.current;
    const rect = element?.getBoundingClientRect();
    // At the destination the window-scrolling toolbar is pinned to its CSS top.
    return rect?.height ? rect.height + (parseFloat(getComputedStyle(element!).top) || 0) : Math.max(
      element?.querySelector<HTMLElement>(".reader-toolbar")?.getBoundingClientRect().bottom || 0,
      element?.querySelector<HTMLElement>(".mobile-log-toolbar")?.getBoundingClientRect().bottom || 0);
  }
  const position = useReadingPosition({ editor: () => editorView.current, preview: () => preview.current,
    toolbarBottom: headingLandingLine });
  const linkPosition = useReadingPosition({ editor: () => editorView.current, preview: () => preview.current,
    toolbarBottom: () => toolbar.current?.getBoundingClientRect().bottom || 0 });
  const ready = Boolean(day?.exists && hasSettledDay);
  const dateLabel = date || (error ? "加载失败" : loading ? "正在加载" : "未选择日期");
  const exportScopes = [{ scope: "day" as const, label: "当前日志", disabled: !ready || loading || Boolean(error) }, { scope: "file" as const, label: "当前源文件", disabled: !ready || loading || Boolean(error) }, { scope: "all" as const, label: "全部日志", disabled: !hasLogs }];
  const editorReady = hasSettledDay;
  const mode = !date || reading ? "preview" : editing.mode;
  const reloadRoute = useRef<number | null>(null);
  // Same-tab reload uses the source implementation's prepaint snapshot and waits
  // for fonts, images and editor layout before revealing the restored surface.
  useLayoutEffect(() => {
    const reload = window.__studyLogReload;
    if (active && reload?.active) {
      reloadRoute.current = navigationRevision;
      window.scrollTo({ top: reload.snapshot.position.windowTop, behavior: "instant" });
    }
  }, [active, reloadContext, navigationRevision]);
  useEffect(() => {
    if (!active || !ready || loading) return;
    const save = () => {
      if (window.__studyLogReload?.active) return;
      try {
        sessionStorage.setItem(LOG_RELOAD_KEY, JSON.stringify({
          url: location.href, date, mode, height: document.documentElement.scrollHeight,
          position: { windowTop: window.scrollY, previewTop: previewPane.current?.scrollTop || 0, editorTop: editorView.current?.scrollDOM.scrollTop || 0 },
          context: { ...reloadNavigation, days: reloadNavigation.days.map(item => ({ ...item, preview: "" })), fileName: day?.fileName || "", outline: headings, activeHeadingId: activeHeading }
        }));
      } catch { /* Reading remains available without session storage. */ }
    };
    window.addEventListener("pagehide", save);
    return () => window.removeEventListener("pagehide", save);
  }, [active, ready, loading, date, mode, reloadNavigation, day?.fileName, headings, activeHeading]);
  useEffect(() => {
    const reload = window.__studyLogReload;
    if (!active || !hasSettledDay || loading || !reload?.active || reload.snapshot.date !== date) return;
    if (!day?.exists) { reload.finish(); return; }
    let frame = 0, stableFrames = 0, lastSize = "";
    const started = performance.now();
    const restoreWhenReady = () => {
      if (!reload.active) return;
      const editor = editorView.current?.scrollDOM;
      const size = `${document.body.scrollHeight}:${previewPane.current?.scrollHeight}:${editor?.scrollHeight}`;
      stableFrames = size === lastSize ? stableFrames + 1 : 0;
      lastSize = size;
      const assetsReady = document.fonts.status === "loaded" && Array.from(preview.current?.querySelectorAll("img") || []).every(image => image.complete);
      if ((stableFrames >= 4 && assetsReady && (mode === "preview" || editor)) || performance.now() - started > 2500) {
        reload.finish();
        window.scrollTo({ top: reload.snapshot.position.windowTop, behavior: "instant" });
        previewPane.current?.scrollTo({ top: reload.snapshot.position.previewTop, behavior: "instant" });
        editor?.scrollTo({ top: reload.snapshot.position.editorTop, behavior: "instant" });
      } else frame = requestAnimationFrame(restoreWhenReady);
    };
    frame = requestAnimationFrame(restoreWhenReady);
    return () => cancelAnimationFrame(frame);
  }, [active, hasSettledDay, day?.exists, loading, date, mode, content]);
  useEffect(() => {
    if (!active || mode !== "split" || !editorReady) return;
    const reader = previewPane.current, editor = editorView.current?.scrollDOM;
    if (!reader || !editor) return;
    let frame = 0;
    let reflected: { element: HTMLElement; top: number } | null = null;
    const sync = (source: HTMLElement, target: HTMLElement) => {
      if (reflected?.element === source && Math.abs(source.scrollTop - reflected.top) < 1) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const sourceRange = source.scrollHeight - source.clientHeight;
        const targetRange = target.scrollHeight - target.clientHeight;
        if (!source.getClientRects().length || !target.getClientRects().length || sourceRange <= 0 || targetRange <= 0) return;
        target.scrollTop = source.scrollTop / sourceRange * targetRange;
        reflected = { element: target, top: target.scrollTop };
      });
    };
    const fromReader = () => sync(reader, editor), fromEditor = () => sync(editor, reader);
    reader.addEventListener("scroll", fromReader, { passive: true });
    editor.addEventListener("scroll", fromEditor, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      reader.removeEventListener("scroll", fromReader);
      editor.removeEventListener("scroll", fromEditor);
    };
  }, [active, mode, editorReady, date]);
  useEffect(() => {
    const element = inlineOutline.current;
    const update = () => setInlineOutlineVisible(Boolean(active && element?.getClientRects().length));
    update();
    if (!active || !element) return;
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [active, ready, mode, reading, headings.length]);
  useEffect(() => { if (inlineOutlineVisible) setOutlineOpen(false); }, [inlineOutlineVisible]);
  // Validate the destination once against the saved document at navigation time.
  // Editing a heading afterwards must not turn a successful navigation into an error.
  useEffect(() => {
    setMissingHeading(Boolean(active && ready && editorReady && heading && day &&
      !findInternalLinkHeading(buildMarkdownOutline(toEditableDayBody(day.date, day.content)), heading)));
  }, [active, ready, editorReady, date, heading, navigationRevision]);
  useEffect(() => { if (mode !== "preview" || editing.dirty) setMissingHeading(false); }, [mode, editing.dirty]);
  const attachments = useEditorAttachments(date, active && !editing.locked && mode !== "preview", editing.resetRevision, () => editorView.current);
  const imageFiles = (files: FileList) => Array.from(files).filter(file => file.type.startsWith("image/"));
  function openLink() {
    const view = editorView.current;
    if (!view || !active) return;
    const { from, to } = view.state.selection.main;
    setLinkSelection({ view, range: { from, to, valid: true }, alias: view.state.doc.sliceString(from, to), document: view.state.doc.toString() });
  }
  const openInternalLink = useCallback(async (target: InternalLinkTarget) => {
    const attempt = ++linkRequest.current;
    setLinkError("");
    try {
      const targetDate = target.date || date;
      if (target.date) {
        const result = await requestLogJson<{ day: DayEntry }>(`/api/logs/day?date=${encodeURIComponent(targetDate)}`);
        if (attempt !== linkRequest.current || currentNavigation.current !== navigationRevision) return;
        if (!result.day.exists) { setLinkError("未找到目标日志"); return; }
      }
      linkPosition.capture(mode);
      if (await onNavigate(targetDate, target.headingText) && attempt === linkRequest.current) {
        setReturnPoint({ date, heading, mode }); editing.onMode("preview");
      }
    } catch (error) {
      if (attempt === linkRequest.current && !(error instanceof Error && error.name === "AbortError")) setLinkError(error instanceof Error ? error.message : "内部链接跳转失败");
    }
  }, [date, heading, mode, navigationRevision, onNavigate, editing.onMode, linkPosition.capture]);
  async function returnFromLink() {
    if (!returnPoint || !(await onNavigate(returnPoint.date, returnPoint.heading))) return;
    returning.current = true; editing.onMode(returnPoint.mode); setLinkError("");
  }
  function changeMode(next: WorkspaceMode) {
    if (next === mode) return;
    position.capture(mode); restorePending.current = true; editing.onMode(next);
  }
  function handlePreviewClick(event: MouseEvent<HTMLDivElement>) {
    if (event.detail !== 3 || event.button !== 0 || event.defaultPrevented || !active || mode !== "preview" || loading || error || !editorReady || editing.locked) return;
    if ("pointerType" in event.nativeEvent && event.nativeEvent.pointerType !== "mouse") return;
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(".markdown-preview") || target.closest("a, button, input, textarea, select, img, pre, code, .mermaid-block")) return;
    event.preventDefault();
    changeMode("source");
    if (reading) onReading(false);
  }
  function changeReading(value: boolean) {
    position.capture(mode);
    onCancelTransition();
    const token = ++readingTransitionToken.current;
    readingTransition.current?.skipTransition?.();
    readingTransition.current = null;
    readingFallback.current?.cancel();
    document.documentElement.classList.remove("reading-mode-transition");
    const apply = () => {
      if (readingTransitionToken.current !== token) return;
      restorePending.current = true;
      flushSync(() => onReading(value));
      position.restore(value ? "preview" : editing.mode);
      restorePending.current = false;
    };
    const transitionDocument = document as ReadingDocument;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.documentElement.classList.add("reading-mode-transition");
    if (!supportsStableViewTransitions(transitionDocument) || reduced) {
      apply();
      if (!reduced) {
        readingFallback.current = document.querySelector(".app-shell")?.animate(
          [{ opacity: 0.78 }, { opacity: 1 }], { duration: 240, easing: "ease-out" }) || null;
        void readingFallback.current?.finished.finally(() => {
          if (readingTransitionToken.current === token) document.documentElement.classList.remove("reading-mode-transition");
        }).catch(() => {});
      } else document.documentElement.classList.remove("reading-mode-transition");
      return;
    }
    try {
      const transition = transitionDocument.startViewTransition!(apply);
      readingTransition.current = transition;
      void transition.ready?.catch(() => {});
      void transition.finished.finally(() => {
        if (readingTransitionToken.current === token) {
          document.documentElement.classList.remove("reading-mode-transition");
          readingTransition.current = null;
        }
      }).catch(() => {});
    } catch { document.documentElement.classList.remove("reading-mode-transition"); apply(); }
  }
  function jumpToOutline(item: MarkdownHeading) {
    setOutlineOpen(false);
    const element = preview.current?.querySelector<HTMLElement>(`#${CSS.escape(item.id)}`);
    if (!element) return;
    setMissingHeading(false);
    const toolbarBottom = headingLandingLine();
    window.scrollTo({ top: Math.max(0, window.scrollY + element.getBoundingClientRect().top - toolbarBottom - 12), behavior: "instant" });
    setActiveHeading(item.id);
  }
  useLayoutEffect(() => {
    if (!active || !restorePending.current) return;
    let frame = 0, attempts = 0;
    const cancelRestore = () => {
      if (!restorePending.current) return;
      restorePending.current = false;
      cancelAnimationFrame(frame);
      onPositionReady();
    };
    const cancelOnScrollKey = (event: KeyboardEvent) => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) cancelRestore();
    };
    const restore = () => {
      editorView.current?.requestMeasure();
      frame = requestAnimationFrame(() => {
        if (!restorePending.current) return;
        const restored = position.restore(mode);
        if (++attempts >= 2 && restored || attempts >= 6) {
          restorePending.current = false;
          onPositionReady();
        } else restore();
      });
    };
    position.restore(mode);
    restore();
    window.addEventListener("wheel", cancelRestore, { passive: true });
    window.addEventListener("touchstart", cancelRestore, { passive: true });
    window.addEventListener("keydown", cancelOnScrollKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("wheel", cancelRestore);
      window.removeEventListener("touchstart", cancelRestore);
      window.removeEventListener("keydown", cancelOnScrollKey);
    };
  }, [active, mode, reading, editorReady, position.restore, onPositionReady]);

  useEffect(() => { setOutlineOpen(false); setActionsOpen(false); }, [date, reading, mode]);
  useEffect(() => { setToolbarMenuOpen(false); }, [active, date, reading, mode]);
  useEffect(() => {
    if (!active || !toolbarMenuOpen) return;
    const closeWithEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setToolbarMenuOpen(false);
      toolbarMenuTrigger.current?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", closeWithEscape);
    return () => window.removeEventListener("keydown", closeWithEscape);
  }, [active, toolbarMenuOpen]);
  useEffect(() => { setLinkError(""); }, [date]);
  useEffect(() => { if (!active) { linkRequest.current++; setOutlineOpen(false); setActionsOpen(false); } }, [active]);
  useEffect(() => { setLinkSelection(null); }, [date, active]);
  useEffect(() => {
    if (!actionsOpen || !actions.current) return;
    const release = containModalFocus(actions.current, () => setActionsOpen(false));
    const unlock = lockBodyScroll();
    return () => { release(); unlock(); };
  }, [actionsOpen]);
  useEffect(() => {
    if (!outlineOpen || !outline.current) return;
    const release = containModalFocus(outline.current, () => setOutlineOpen(false));
    const unlock = lockBodyScroll();
    return () => { release(); unlock(); };
  }, [outlineOpen]);
  useLayoutEffect(() => {
    const element = toolbar.current;
    if (!active || !element) return;
    const controls = element.querySelector<HTMLElement>(".reader-log-controls");
    const update = () => {
      if (controls) fitLogToolbar(controls);
      const reader = element.closest<HTMLElement>(".reader");
      reader?.style.setProperty("--reader-toolbar-height", `${element.offsetHeight}px`);
      element.closest<HTMLElement>(".workspace")?.style.setProperty("--log-toolbar-height", `${element.offsetHeight}px`);
      reader?.style.setProperty("--reader-toolbar-bottom", `${element.getBoundingClientRect().bottom}px`);
      if (!toolbarMenuTrigger.current?.getClientRects().length) setToolbarMenuOpen(false);
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    if (controls) { observer.observe(controls); for (const child of controls.children) observer.observe(child); }
    update();
    window.addEventListener("resize", update);
    return () => { observer.disconnect(); window.removeEventListener("resize", update); };
    // These inputs can swap equal-width actions without triggering ResizeObserver.
  }, [active, reading, mode, ready, inlineOutlineVisible, headings.length, editing.busy,
    navigation?.showAdjacent, Boolean(navigation?.onReturnRag), Boolean(navigation?.onReturnStats), Boolean(navigation?.onReturnNotes), returnPoint]);
  useEffect(() => {
    if (!active || !ready || !editorReady) return;
    if (reloadRoute.current === navigationRevision) return;
    const frame = requestAnimationFrame(() => {
      if (scrollTarget !== null) { window.scrollTo({ top: scrollTarget, behavior: "instant" }); return; }
      const target = findInternalLinkHeading(headings, heading);
      const element = target ? document.getElementById(target.id) : null;
      if (element) window.scrollTo({ top: Math.max(0, window.scrollY + element.getBoundingClientRect().top - headingLandingLine() - 12), behavior: "instant" });
      else window.scrollTo({ top: 0, behavior: "instant" });
      if (heading) onHeadingLocated?.(date, heading, Boolean(element));
    });
    return () => cancelAnimationFrame(frame);
  }, [active, ready, editorReady, date, heading, scrollTarget, navigationRevision, onHeadingLocated]);
  useEffect(() => {
    if (!active || !returning.current || !returnPoint || date !== returnPoint.date || loading || !editorReady) return;
    let frame = 0, attempts = 0;
    const restore = () => { frame = requestAnimationFrame(() => {
      if (linkPosition.restore(mode) || ++attempts >= 6) { returning.current = false; setReturnPoint(null); }
      else restore();
    }); };
    restore(); return () => cancelAnimationFrame(frame);
  }, [active, date, loading, editorReady, mode, returnPoint, linkPosition.restore]);
  useEffect(() => {
    if (!active || !search || !ready || !editorReady || mode !== "preview") return;
    const frame = requestAnimationFrame(() => {
      const hit = preview.current?.querySelector<HTMLElement>(search.scope === "heading" ? "h3 .search-hit-highlight" : ".search-hit-highlight");
      if (hit) window.scrollTo({ top: Math.max(0, window.scrollY + hit.getBoundingClientRect().top - (toolbar.current?.getBoundingClientRect().bottom || 0) - 12), behavior: "instant" });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, search, ready, editorReady, mode, navigationRevision]);
  useEffect(() => {
    if (!active || !ready) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const top = (toolbar.current?.getBoundingClientRect().bottom || 0) + 24;
        let active = headings[0]?.id || "";
        for (const item of headings) if ((document.getElementById(item.id)?.getBoundingClientRect().top ?? Infinity) <= top) active = item.id;
        setActiveHeading(active);
      });
    };
    update(); window.addEventListener("scroll", update, { passive: true });
    return () => { cancelAnimationFrame(frame); window.removeEventListener("scroll", update); };
  }, [active, ready, headings]);

  const outlineButton = <button className="reading-mode-icon" type="button" title="打开大纲" aria-label="打开日志大纲" disabled={!headings.length || !ready} onClick={() => setOutlineOpen(true)}><LayoutList size={17} /></button>;
  const modes = [["preview", "浏览", Eye], ["source", "源码", Edit3], ["split", "分屏", FileText]] as const;
  const modeIndex = mode === "preview" ? 0 : mode === "source" ? 1 : 2;
  const modeButtons = (mobile = false) => <div className={`${mobile ? "mobile-mode-switch" : "view-mode-switch"} motion-segmented`} data-selected-index={mobile ? Math.min(modeIndex, 1) : modeIndex} style={{ "--segment-count": mobile ? 2 : 3 } as CSSProperties} role="group" aria-label="工作区模式">{modes.filter(([value]) => !mobile || value !== "split").map(([value, label, Icon]) => <button key={value} type="button" className={`${mobile ? "" : "view-mode-button"}${(mode === value || (mobile && mode === "split" && value === "source")) ? " active" : ""}`} title={label} aria-label={label} disabled={!date} aria-pressed={mode === value || (mobile && mode === "split" && value === "source")} onClick={() => changeMode(value)}><Icon size={mobile ? 16 : 15} />{label}</button>)}</div>;
  const saveButton = (mobile = false) => <button className={mobile ? "mobile-toolbar-icon primary" : "button primary toolbar-save-button"} type="button" title={editing.busy ? "保存中" : "保存"} aria-label={editing.busy ? "保存中" : "保存"} disabled={!editorReady || !active || editing.busy || (!editing.dirty && Boolean(day?.exists))} onClick={editing.onSave}>{mobile && editing.busy ? <RefreshCw className="mobile-spinner" size={17} /> : <Save size={mobile ? 17 : 15} />}{!mobile && (editing.busy ? "保存中" : "保存")}</button>;
  const dayNavigator = () => (returnPoint || navigation?.onReturnRag || navigation?.onReturnStats || navigation?.showAdjacent) && <div className="day-navigator" aria-label="日志浏览导航">
    {returnPoint && <button className="day-nav-button" type="button" disabled={editing.busy} title="返回内部链接跳转前的位置" aria-label="返回链接前位置" onClick={() => void returnFromLink()}><CornerUpLeft size={14} />返回</button>}
    {navigation?.onReturnRag && <button className="day-nav-button" type="button" disabled={editing.busy} title="返回知识问答" aria-label="返回问答" onClick={navigation.onReturnRag}><CornerUpLeft size={14} />返回问答</button>}
    {navigation?.onReturnStats && <button className="day-nav-button" type="button" disabled={editing.busy} title="返回学习统计" aria-label="返回统计" onClick={navigation.onReturnStats}><CornerUpLeft size={14} />返回统计</button>}
    {navigation?.showAdjacent && <>
      <button className="day-nav-button" type="button" disabled={!navigation.previousDate || editing.busy} title="上一篇" aria-label="上一篇" onClick={() => navigation.previousDate && void onNavigate(navigation.previousDate)}><ChevronLeft size={14} />上一篇</button>
      <button className="day-nav-button" type="button" disabled={!navigation.nextDate || editing.busy} title="下一篇" aria-label="下一篇" onClick={() => navigation.nextDate && void onNavigate(navigation.nextDate)}>下一篇<ChevronRight size={14} /></button>
    </>}
  </div>;
  const renderOutline = (popup: boolean) => <nav className="preview-outline" aria-label="当前日志大纲" ref={popup ? outline : inlineOutline} role={popup ? "dialog" : undefined} aria-modal={popup ? true : undefined}>
    {popup && <button className="button icon-only mobile-outline-close" type="button" aria-label="关闭大纲" onClick={() => setOutlineOpen(false)}><X size={18} /></button>}
    <div className="preview-outline-inner"><div className="preview-outline-title">目录</div><div className="preview-outline-list">
      {headings.map(item => <div className={`outline-row${item.id === activeHeading ? " active" : ""}`} key={item.id} style={{ "--outline-indent": `${Math.max(0, item.level - (headings[0]?.level || 3)) * 12}px` } as CSSProperties}>
        <button className="outline-item" type="button" title={item.text} aria-current={item.id === activeHeading ? "location" : undefined} onClick={() => jumpToOutline(item)}>{item.text}</button>
        {item.level === 3 && <button className={`outline-favorite${favoriteByHeading.has(item.id) ? " active" : ""}`} type="button" disabled={!favorites.loaded || favorites.busy || editing.dirty} title={editing.dirty ? "保存修改后可收藏小节" : favoriteByHeading.has(item.id) ? "取消收藏" : "收藏小节"} aria-label={`${favoriteByHeading.has(item.id) ? "取消收藏" : "收藏章节"}：${item.text}`} aria-pressed={favoriteByHeading.has(item.id)} onClick={event => void toggleFavorite(item, event.currentTarget)}><Star size={14} fill={favoriteByHeading.has(item.id) ? "currentColor" : "none"} /></button>}
      </div>)}
    </div></div>
  </nav>;
  const reloadLoading = <div className="log-reload-loading"><WorkspaceState kind="loading" title="正在加载日志" /></div>;

  return <>
    <div className={`reader-toolbar-container${loading && content.trim() ? " pending" : ""}`} ref={toolbar}><div className={`reader-toolbar reader-toolbar-log${reading ? " reading-active" : ""}`}>
      <div className="reading-mode-toolbar"><div className="reading-mode-identity"><BookOpen size={17} /><h2>{date}</h2></div><div className="reading-mode-actions">{dayNavigator()}{outlineButton}<button className="reading-mode-icon" type="button" aria-label="退出阅读" title="退出阅读模式" onClick={() => changeReading(false)}><Minimize2 size={17} /></button></div></div>
      <div className="reader-log-identity"><span className="eyebrow">{day?.fileName || reloadContext?.fileName || "学习日志"}</span><div className="reader-heading-row"><h2>{dateLabel}</h2></div></div>
      <div className="reader-controls reader-log-controls">
        <div className="reader-navigator-desktop">{dayNavigator()}</div>
        <div className="reader-secondary-actions">
          {navigation?.onReturnNotes && <button className="button secondary" type="button" title="返回随记" onClick={navigation.onReturnNotes}><CornerUpLeft size={15} />返回随记</button>}
          {mode !== "preview" && <div className="toolbar-actions editor-toolbar-actions">
            <button className="button secondary" type="button" title="内部链接" aria-label="内部链接" disabled={!editorReady || attachments.busy || editing.busy} onClick={openLink}><Link2 size={15} />内部链接</button>
            <button className="button secondary" type="button" title="插入图片" aria-label="插入图片" disabled={!editorReady || attachments.busy || editing.busy} onClick={() => imageInput.current?.click()}><Upload size={15} />插入图片</button>
            <button className="button secondary" type="button" title="放弃修改" disabled={!editing.dirty || editing.busy} onClick={editing.onDiscard}><Eye size={15} />放弃修改</button>
          </div>}
        </div>
        <div className="reader-mode-actions"><select className="log-mode-select" disabled={!date} value={mode} aria-label="工作区模式" onChange={event => changeMode(event.target.value as WorkspaceMode)}>{modes.map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select>{modeButtons()}</div>
        <div className="toolbar-actions day-toolbar-actions">
          <button className="button secondary log-action-refresh" type="button" title="刷新" aria-label="刷新" disabled={!date || editing.busy} onClick={editing.onReload}><RefreshCw size={15} />刷新</button>
          <ExportMenu scopes={exportScopes} onExport={exporting.run} busy={exporting.busy} disabled={!active || !hasLogs} />
          <button className="button secondary log-action-backup" type="button" aria-label="日志历史版本" title="历史版本" disabled={!date || editing.busy} onClick={editing.onBackups}><DatabaseBackup size={15} />历史版本</button>
          <button className="button danger toolbar-danger-action log-action-delete" type="button" aria-label="删除当前日志" title="删除" disabled={!day?.exists || editing.busy} onClick={editing.onDelete}><Trash2 size={15} />删除</button>
          <div className={`log-toolbar-more export-menu${mode === "preview" && !inlineOutlineVisible && headings.length && ready ? " has-log-menu-actions" : ""}${mode !== "preview" || navigation?.onReturnNotes ? " has-secondary-menu-actions" : ""}`} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setToolbarMenuOpen(false); }}>
            <button ref={toolbarMenuTrigger} className="button secondary" type="button" title="更多日志操作" aria-label="更多操作" aria-expanded={toolbarMenuOpen} aria-controls="log-toolbar-popover" onClick={() => setToolbarMenuOpen(value => !value)}><MoreHorizontal size={18} /></button>
            {toolbarMenuOpen && <div id="log-toolbar-popover" className="export-popover log-toolbar-popover" role="group" aria-label="更多日志操作" onClick={event => { if (event.target instanceof Element && event.target.closest("button")) { toolbarMenuTrigger.current?.focus({ preventScroll: true }); setToolbarMenuOpen(false); } }}>
              <div className="log-overflow-navigation">{dayNavigator()}</div>
              {mode === "preview" && !inlineOutlineVisible && headings.length > 0 && ready && <button type="button" onClick={() => setOutlineOpen(true)}><LayoutList size={15} />大纲</button>}
              <div className="log-overflow-secondary">
              {navigation?.onReturnNotes && <button type="button" onClick={navigation.onReturnNotes}><CornerUpLeft size={15} />返回随记</button>}
              {mode !== "preview" && <>
                <button type="button" disabled={!editorReady || attachments.busy || editing.busy} onClick={openLink}><Link2 size={15} />内部链接</button>
                <button type="button" disabled={!editorReady || attachments.busy || editing.busy} onClick={() => imageInput.current?.click()}><Upload size={15} />插入图片</button>
                <button type="button" disabled={!editing.dirty || editing.busy} onClick={editing.onDiscard}><Eye size={15} />放弃修改</button>
              </>}
              </div>
              <button className="log-overflow-refresh" type="button" disabled={!date || editing.busy} onClick={editing.onReload}><RefreshCw size={15} />刷新</button>
              <div className="log-overflow-export"><ExportMenu variant="items" scopes={exportScopes.map(item => ({ ...item, label: `导出${item.label}` }))} onExport={exporting.run} busy={exporting.busy} disabled={!active || !hasLogs} /></div>
              <button className="log-overflow-backup" type="button" aria-label="日志历史版本" disabled={!date || editing.busy} onClick={editing.onBackups}><DatabaseBackup size={15} />历史版本</button>
              <button className="log-overflow-delete danger" type="button" aria-label="删除当前日志" disabled={!day?.exists || editing.busy} onClick={editing.onDelete}><Trash2 size={15} />删除</button>
            </div>}
          </div>
          {saveButton()}
        </div>
      </div>
      <div className="mobile-log-toolbar"><div className="mobile-log-identity"><strong>{dateLabel}</strong></div><div className="mobile-log-actions">{modeButtons(true)}{saveButton(true)}<button className="mobile-toolbar-icon" type="button" aria-label="更多日志操作" onClick={() => setActionsOpen(true)}><MoreHorizontal size={19} /></button></div></div>
    </div></div>
    <div className={`reader-content editing-workspace mode-${mode}`} data-workspace-transition-surface>
    {mode !== "preview" && reloadLoading}
    <InlineStatus show={Boolean(linkError)}><div className="editor-navigation-status" role="alert">{linkError}</div></InlineStatus>
    <InlineStatus show={Boolean(favorites.error)}><div className="editor-navigation-status" role="alert">{favorites.error}<button className="button secondary" type="button" onClick={() => void favorites.reload()}>重试收藏</button></div></InlineStatus>
    <InlineStatus show={Boolean(missingHeading)}><div className="editor-navigation-status" role="status">未找到目标小节，已打开该日日志。<button className="button secondary" type="button" onClick={() => setMissingHeading(false)}>关闭</button></div></InlineStatus>
    <input ref={imageInput} type="file" multiple accept={IMAGE_ACCEPT} hidden aria-label="选择日志图片" onChange={event => { const files = Array.from(event.target.files || []); event.target.value = ""; void attachments.upload(files); }} />
    <InlineStatus show={Boolean(attachments.status)}><div className="editor-attachment-status" role={attachments.failed ? "alert" : "status"}>{attachments.status}</div></InlineStatus>
    <AppFeedback feedback={editing.error ? { message: editing.error, tone: "error", action: editing.conflict ? { label: "重新读取", onClick: editing.onReload } : undefined } : null} onDismiss={editing.onDismissError} />
    <AppFeedback feedback={error && hasSettledDay && !loadErrorDismissed ? { message: error, tone: "error", action: { label: "重试", onClick: onRetry } } : null} onDismiss={() => setLoadErrorDismissed(true)} />
    <AppFeedback feedback={active && editing.saved && !editing.dirty && !editing.error ? { message: "已保存", tone: "success" } : null} onDismiss={() => {}} />
    <div className="reader-preview-pane" ref={previewPane} onClick={handlePreviewClick} style={{ display: mode === "source" ? "none" : undefined }}>
    {showInitialLoading || blockingError || reloadContext || (!content.trim() && (!loading || hasSettledDay)) ? <div className={`preview-workspace${(showInitialLoading || blockingError || reloadContext?.outline.length) && mode === "preview" ? " has-outline" : ""}`}><div className="preview-pane">
      {mode === "preview" && reloadLoading}
      {showInitialLoading ? <WorkspaceState kind="loading" title={date ? `正在加载 ${date}` : "正在加载日志"} className="preview-loading" /> : blockingError ? <WorkspaceState kind="error" title="日志加载失败" description={blockingError} className="preview-empty" actions={<button className="button secondary" type="button" onClick={onRetry}><RefreshCw size={15} />重新加载</button>} /> : <WorkspaceState kind="empty" icon={FileText} title={date ? "暂无正文" : hasLogs ? "未选择日志" : "暂无学习日志"} description={date ? "切换到“源码”，写下这一天的学习内容。" : hasLogs ? "选择一个日期，查看当天的学习内容。" : "点击“今天”，记下今天学到的内容。"} layout="module" className="log-empty-state" />}
    </div>{(showInitialLoading || blockingError || reloadContext?.outline.length) && mode === "preview" && <nav className="preview-outline" aria-label="当前日志大纲" aria-busy="true"><div className="preview-outline-inner"><div className="preview-outline-title">目录</div>{reloadContext?.outline.length ? <div className="preview-outline-list">{reloadContext.outline.map(item => <div className={`outline-row${item.id === reloadContext.activeHeadingId ? " active" : ""}`} key={item.id}><button className="outline-item" type="button" disabled>{item.text}</button>{item.level === 3 && <button className="outline-favorite" type="button" disabled aria-label={`收藏 ${item.text}`}><Star size={14} /></button>}</div>)}</div> : <WorkspaceState kind={blockingError ? "error" : "loading"} layout="compact" title={blockingError ? "等待日志重新加载" : "正在加载目录"} />}</div></nav>}</div> : <div className={`preview-workspace${headings.length && mode === "preview" ? " has-outline" : ""}`}>
      <div className="preview-pane">{mode === "preview" && reloadLoading}<MarkdownPreview active={active} containerRef={preview} content={content} headings={headings} themeMode={theme} textHighlight={search || undefined} onInternalLink={openInternalLink} />
        {!reading && <button className="reading-mode-entry preview-reading-mode-entry" type="button" aria-label="进入阅读模式" title="进入阅读模式" onClick={() => changeReading(true)}><Maximize2 size={18} /></button>}
      </div>{headings.length > 0 && mode === "preview" && renderOutline(false)}
    </div>}
    </div>
    <div className="source-workspace" style={{ display: mode === "preview" ? "none" : undefined }} inert={!active || mode === "preview"}
      onPasteCapture={event => { const files = imageFiles(event.clipboardData.files); if (files.length) { event.preventDefault(); void attachments.upload(files); } }}
      onDropCapture={event => { const files = imageFiles(event.dataTransfer.files); if (files.length) { event.preventDefault(); void attachments.upload(files); } }}
      onDragOver={event => { if (Array.from(event.dataTransfer.items).some(item => item.type.startsWith("image/"))) event.preventDefault(); }}>
      {hasSettledDay ? <LogEditor date={date} value={editing.body} active={active && editorReady && !editing.locked && mode !== "preview"} onChange={editing.onChange} onSave={editing.onSave} onInternalLink={() => { if (!editing.busy && !attachments.busy) openLink(); }} onUpdate={attachments.update} onView={view => { editorView.current = view; }}
        tools={<MarkdownEditMenu disabled={!active || editing.locked || attachments.busy} onCommand={command => { if (editorView.current) applyMarkdownEdit(editorView.current, command); }} onInternalLink={openLink} onImage={() => imageInput.current?.click()} />}
      /> : blockingError ? <WorkspaceState kind="error" title="日志加载失败" description={blockingError} className="source-empty" actions={<button className="button secondary" type="button" onClick={onRetry}><RefreshCw size={15} />重新加载</button>} /> : showInitialLoading ? <WorkspaceState kind="loading" title={`正在加载 ${date}`} className="source-empty" /> : !loading ? <WorkspaceState kind="empty" title="未选择日志" description={hasLogs ? "选择一个日期，查看当天的学习内容。" : "点击“今天”，记下今天学到的内容。"} className="source-empty" /> : null}
    </div></div>
    {active && favoriteFeedback?.kind === "added" && <FavoriteSuccessNotice {...favoriteFeedback} onClose={() => setFavoriteFeedback(null)} onGroup={() => { setOutlineOpen(false); setFavoriteGroup(favoriteFeedback.id); }} />}
    {active && favoriteFeedback?.kind === "remove" && <FavoriteRemovePopover {...favoriteFeedback} busy={favorites.busy} error={favorites.error} onClose={() => setFavoriteFeedback(null)} onConfirm={() => favorites.remove(favoriteFeedback.id)} />}
    {active && favoriteGroup && <FavoriteGroupDialog favoriteId={favoriteGroup} favorites={favorites} onClose={() => setFavoriteGroup("")} onOpenCenter={onOpenFavorites} />}
    {outlineOpen && <div className="reader-outline-modal mobile-panel-outline" onClick={() => setOutlineOpen(false)}><div onClick={event => event.stopPropagation()}>{renderOutline(true)}</div></div>}
    {actionsOpen && <div className="mobile-sheet-backdrop" onClick={() => setActionsOpen(false)}><section className="mobile-action-sheet" ref={actions} role="dialog" aria-modal="true" aria-label="日志操作" onClick={event => event.stopPropagation()}>
      <div className="mobile-sheet-header"><div><strong>日志操作</strong><span>{date || "未选择日期"}</span><span>{day?.fileName || "学习日志"}</span></div><button type="button" aria-label="关闭日志操作" onClick={() => setActionsOpen(false)}><X size={18} /></button></div>
      <div className="mobile-sheet-grid">
        {returnPoint && <button type="button" aria-label="返回链接前位置" disabled={editing.busy} onClick={() => { setActionsOpen(false); void returnFromLink(); }}><CornerUpLeft size={18} />返回</button>}
        {navigation?.onReturnRag && <button type="button" disabled={editing.busy} onClick={() => { setActionsOpen(false); navigation.onReturnRag?.(); }}><CornerUpLeft size={18} />返回问答</button>}
        {navigation?.onReturnStats && <button type="button" disabled={editing.busy} onClick={() => { setActionsOpen(false); navigation.onReturnStats?.(); }}><CornerUpLeft size={18} />返回统计</button>}
        {navigation?.onReturnNotes && <button type="button" disabled={editing.busy} onClick={() => { setActionsOpen(false); navigation.onReturnNotes?.(); }}><CornerUpLeft size={18} />返回随记</button>}
        <button type="button" disabled={!navigation?.previousDate || editing.busy} onClick={() => { setActionsOpen(false); if (navigation?.previousDate) void onNavigate(navigation.previousDate); }}><ChevronLeft size={18} />上一篇</button>
        <button type="button" disabled={!navigation?.nextDate || editing.busy} onClick={() => { setActionsOpen(false); if (navigation?.nextDate) void onNavigate(navigation.nextDate); }}><ChevronRight size={18} />下一篇</button>
        {mode !== "preview" && <button type="button" disabled={!editorReady || attachments.busy || editing.busy} onClick={() => { setActionsOpen(false); openLink(); }}><Link2 size={18} />内部链接</button>}
        <button type="button" disabled={!date || editing.busy} onClick={() => { setActionsOpen(false); editing.onReload(); }}><RefreshCw size={18} />刷新</button>
        {mode === "preview" && !inlineOutlineVisible && headings.length > 0 && ready && <button type="button" onClick={() => { setActionsOpen(false); setOutlineOpen(true); }} aria-label="打开日志大纲"><LayoutList size={18} />大纲</button>}
        {onOpenAi && <button type="button" onClick={() => { setActionsOpen(false); onOpenAi(); }}><PanelRightOpen size={18} />AI 工具</button>}
        <button type="button" disabled={!editorReady || mode === "preview" || attachments.busy || editing.busy} onClick={() => { setActionsOpen(false); imageInput.current?.click(); }}><Upload size={18} />插入图片</button>
        <button type="button" disabled={!editing.dirty || editing.busy} onClick={() => { setActionsOpen(false); editing.onDiscard(); }}><Eye size={18} />放弃修改</button>
        <button type="button" aria-label="日志历史版本" disabled={!date || editing.busy} onClick={() => { setActionsOpen(false); editing.onBackups(); }}><DatabaseBackup size={18} />历史版本</button>
        <button className="danger" type="button" aria-label="删除当前日志" disabled={!day?.exists || editing.busy} onClick={() => { setActionsOpen(false); editing.onDelete(); }}><Trash2 size={18} />删除日志</button>
      </div>
      <div className="mobile-sheet-section"><span>导出</span><div>
        {exportScopes.map(item => <button key={item.scope} type="button" aria-label={`导出${item.label}`} disabled={!active || exporting.busy || item.disabled} onClick={() => { setActionsOpen(false); void exporting.run(item.scope); }}>{item.scope === "file" ? "源文件" : item.label}</button>)}
      </div></div>
    </section></div>}
    {linkSelection && active && createPortal(<InternalLinkDialog initialAlias={linkSelection.alias} onClose={() => setLinkSelection(null)} onInsert={markdown => {
      if (editorView.current === linkSelection.view && linkSelection.view.state.doc.toString() === linkSelection.document) insertAtRange(linkSelection.view, linkSelection.range, markdown);
      setLinkSelection(null);
    }} />, document.body)}
  </>;
}
