"use client";

import { formatPlatformCredit } from "@/lib/platform-credit";
import type { PlatformModelController } from "@/hooks/use-platform-model";
import { RagHistoryNavigation, sourcePosition, useRagHistoryPlacement, type RagHistoryControl, type RagHistoryPosition } from "./RagHistoryNavigation";

import "@/app/rag-workspace.css";

import { ArrowDown, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Copy, FileText, LoaderCircle, MessageSquareText, Pencil, RotateCcw, Send, Square } from "lucide-react";
import { Fragment, type FormEvent, type KeyboardEvent, type ReactNode, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { RagSources } from "@/components/RagSources";
import { MarkdownPreview } from "@/components/MarkdownPreview";
import { PageToolbar, WorkspaceState } from "@study-log/ui";
import type { RagAnswerMode, RagChatMessage, RagCitation } from "@/lib/rag-types";
import { stripRagCitationLabels } from "@/lib/rag-answer";
import type { RagAnswerMessage } from "@/lib/rag-answer-versions";
import { useSmoothRagAnswer } from "@/hooks/use-smooth-rag-answer";
import { captureRagReadingAnchor, ragDocumentWillScroll, restoreRagReadingAnchor, type RagReadingAnchor } from "@/lib/rag-reading-anchor";
import { ragTimeSeparators } from "@/lib/rag-message-time";

const RagAnswerBody = memo(function RagAnswerBody({ message, content, enabled, themeMode, onCitation }: {
  message: RagAnswerMessage; content: string; enabled: boolean; themeMode: "light" | "dark";
  onCitation: (messageId: string, citation: RagCitation, target: HTMLButtonElement, quote?: string) => void;
}) {
  const sourceIds = useMemo(() => (message.citations || []).map(citation => citation.sourceId), [message.citations]);
  const openSource = useCallback((sourceId: string, target: HTMLButtonElement, quote?: string) => {
    const citation = message.citations?.find(item => item.sourceId === sourceId);
    if (citation) onCitation(message.id, citation, target, quote);
  }, [message.id, message.citations, onCitation]);
  return <MarkdownPreview content={content} active={enabled} themeMode={themeMode} citationSourceIds={sourceIds} onCitationLink={openSource} />;
});

interface RagWorkspaceProps {
  history?: RagHistoryControl;
  availability?: { title: string; description?: string; actions?: ReactNode };
  feedback?: ReactNode;
  historyUnavailable?: boolean;
  noLogs?: boolean;
  onOpenLog?: () => void;
  active: boolean;
  visible: boolean;
  disabled?: boolean;
  messages: RagAnswerMessage[];
  messageTimes?: ReadonlyMap<string, string>;
  questionEditing?: boolean;
  editableQuestionIds?: string[];
  questionEdit?: { id: string; body: string; error: string; orphaned?: boolean } | null;
  onBeginQuestionEdit?: (id: string) => void;
  onQuestionEditChange?: (body: string) => void;
  onCancelQuestionEdit?: () => void;
  onSendQuestionEdit?: () => void;
  viewingPreviousAnswer?: boolean;
  answerActionBusy?: boolean;
  onAnswerVersion: (questionId: string, answerId: string) => void;
  onSaveAnswer: (taskId: string) => void;
  onDiscardAnswer: (taskId: string) => void;
  initializing: boolean;
  question: string;
  stage: string;
  generating: boolean;
  themeMode: "light" | "dark";
  modelPicker?: PlatformModelController;
  answerMode: RagAnswerMode;
  focusRequestToken: number;
  sessionNavigationToken: number;
  answerStartToken: number;
  onQuestionChange: (value: string) => void;
  onAnswerModeChange: (mode: RagAnswerMode) => void;
  onSubmit: () => void;
  onStop: () => void;
  onRegenerate: (answerId: string) => void;
  onCitation: (citation: RagCitation, quote?: string) => void;
}

export function RagWorkspace({
  availability,
  feedback,
  historyUnavailable = false,
  noLogs = false,
  active,
  onOpenLog,
  visible,
  disabled = false,
  messages,
  history,
  messageTimes,
  questionEditing = false,
  editableQuestionIds = [],
  questionEdit = null,
  onBeginQuestionEdit,
  onQuestionEditChange,
  onCancelQuestionEdit,
  onSendQuestionEdit,
  viewingPreviousAnswer = false,
  answerActionBusy = false,
  onAnswerVersion,
  onSaveAnswer,
  onDiscardAnswer,
  initializing,
  question,
  stage,
  generating,
  themeMode,
  answerMode, modelPicker,
  focusRequestToken,
  sessionNavigationToken,
  answerStartToken,
  onQuestionChange,
  onAnswerModeChange,
  onSubmit,
  onStop,
  onRegenerate,
  onCitation
}: RagWorkspaceProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const composerRef = useRef<HTMLFormElement | null>(null);
  const followOutputRef = useRef(false);
  const bottomReturnFrameRef = useRef(0);
  const workspaceRef = useRef<HTMLDivElement | null>(null);
  const readingAnchorRef = useRef<RagReadingAnchor | null>(null);
  const scrollYRef = useRef(0);
  const wasAnswerStartTokenRef = useRef(answerStartToken);
  const wasPresentingRef = useRef(generating);
  const lastNavigationToken = useRef<number | null>(null);
  const lastFocusToken = useRef(0);
  const copyResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [composerHidden, setComposerHidden] = useState(false);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const historySnapshot = useRef<RagHistoryPosition | undefined>(undefined);
  const enabled = active && visible;
  const output = messages.at(-1);
  const presented = useSmoothRagAnswer(output, generating, sessionNavigationToken, answerStartToken, enabled);
  const presenting = generating || presented.pending;
  const canAsk = !availability;
  const composerDisabled = generating || initializing;
  const hasMessages = messages.length > 0;

  useEffect(() => {
    return () => {
      if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
    };
  }, []);


  useEffect(() => {
    if (!enabled || !canAsk || composerDisabled || focusRequestToken <= lastFocusToken.current) return;
    lastFocusToken.current = focusRequestToken;
    textareaRef.current?.focus();
  }, [enabled, canAsk, composerDisabled, focusRequestToken]);

  useEffect(() => {
    if (!canAsk || question.trim() || generating) setComposerHidden(false);
  }, [canAsk, generating, question]);

  useLayoutEffect(() => {
    if (questionEdit?.error) followOutputRef.current = false;
  }, [questionEdit?.error]);

  useLayoutEffect(() => {
    if (enabled && lastNavigationToken.current === sessionNavigationToken) return;
    cancelAnimationFrame(bottomReturnFrameRef.current); bottomReturnFrameRef.current = 0;
    wasPresentingRef.current = presenting;
    wasAnswerStartTokenRef.current = answerStartToken;
    followOutputRef.current = false;
    if (!enabled) return;
    lastNavigationToken.current = sessionNavigationToken;
    setComposerHidden(false);
    followOutputRef.current = Boolean(messages.length && !history?.readingPosition);
    scrollYRef.current = window.scrollY;
  }, [enabled, sessionNavigationToken]);

  useLayoutEffect(() => { readingAnchorRef.current = null; }, [enabled, sessionNavigationToken, answerStartToken, output?.id]);

  const followLatest = useCallback(() => {
    if (!enabled || !workspaceRef.current?.getClientRects().length) return;
    if (bottomReturnFrameRef.current) return;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" });
    scrollYRef.current = window.scrollY;
    setAwayFromBottom(false);
  }, [enabled]);

  useEffect(() => () => cancelAnimationFrame(bottomReturnFrameRef.current), []);

  const returnToBottom = () => {
    cancelAnimationFrame(bottomReturnFrameRef.current);
    readingAnchorRef.current = null;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      bottomReturnFrameRef.current = 0; followOutputRef.current = true; followLatest(); setComposerHidden(false); return;
    }
    followOutputRef.current = false;
    const from = window.scrollY, started = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 360);
      const target = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      window.scrollTo({ top: from + (target - from) * (1 - (1 - progress) ** 3), behavior: "instant" });
      if (progress < 1) bottomReturnFrameRef.current = requestAnimationFrame(tick);
      else { bottomReturnFrameRef.current = 0; followOutputRef.current = true; followLatest(); setComposerHidden(false); }
    };
    bottomReturnFrameRef.current = requestAnimationFrame(tick);
  };

  const updateBottomDistance = useCallback(() => {
    if (!enabled) return;
    const conversation = workspaceRef.current?.querySelector('.rag-conversation');
    if (!conversation) return;
    setAwayFromBottom(Boolean(conversation.querySelector(".rag-message")) && document.documentElement.scrollHeight - window.scrollY - window.innerHeight > 32);
  }, [enabled]);
  useLayoutEffect(updateBottomDistance);

  useLayoutEffect(() => {
    if (!enabled) return;
    const textarea = textareaRef.current;
    if (!textarea) return;
    const atBottom = document.documentElement.scrollHeight - window.scrollY - window.innerHeight <= 2;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 180)}px`;
    if (atBottom) { readingAnchorRef.current = null; followLatest(); }
  }, [enabled, canAsk, question, followLatest]);

  useRagHistoryPlacement(workspaceRef, sessionNavigationToken, !initializing && messages.length > 0,
    history?.readingPosition, () => { followOutputRef.current = true; followLatest(); }, enabled);

  useLayoutEffect(() => {
    if (!enabled) {
      wasAnswerStartTokenRef.current = answerStartToken;
      wasPresentingRef.current = presenting;
      followOutputRef.current = false;
      return;
    }
    const startedHere = wasAnswerStartTokenRef.current !== answerStartToken;
    const wasPresenting = wasPresentingRef.current;
    wasAnswerStartTokenRef.current = answerStartToken;
    wasPresentingRef.current = presenting;
    if (startedHere) followOutputRef.current = true;
    // Render new output and its completion at the bottom while this answer owns it.
    // Saved-session/title snapshots and ordinary parent renders never reclaim ownership.
    if ((presenting || wasPresenting) && followOutputRef.current) {
      followLatest();
    }
  }, [enabled, output?.id, presented.content, output?.status, generating, presenting, answerStartToken, followLatest]);

  const restoreReading = useCallback(() => {
    const root = workspaceRef.current, anchor = readingAnchorRef.current;
    if (!enabled || !root || !anchor || followOutputRef.current) return;
    const before = window.scrollY, anchoredY = anchor.y;
    if (!restoreRagReadingAnchor(root, anchor)) readingAnchorRef.current = null;
    // Layout corrections are not user input and cannot resume following or hide the composer.
    else if (before !== window.scrollY || anchoredY !== before) scrollYRef.current = window.scrollY;
  }, [enabled]);
  useLayoutEffect(() => { restoreReading(); });
  useEffect(() => {
    const root = workspaceRef.current;
    if (!enabled || !root) return;
    const observer = new ResizeObserver(() => {
      if (!root.getClientRects().length) { followOutputRef.current = false; readingAnchorRef.current = null; return; }
      if (followOutputRef.current) followLatest();
      else restoreReading();
      updateBottomDistance();
    });
    observer.observe(root);
    const content = root.querySelector(".rag-message-list");
    if (content) observer.observe(content);
    return () => observer.disconnect();
  }, [enabled, sessionNavigationToken, hasMessages, restoreReading, followLatest, updateBottomDistance]);

  useEffect(() => {
    if (!enabled) return;
    scrollYRef.current = window.scrollY;
    let travel = 0;
    let direction = 0;
    let touchY = 0;
    const startManualScroll = (target: EventTarget | null, delta: number) => {
      if (!ragDocumentWillScroll(target, delta)) return;
      cancelAnimationFrame(bottomReturnFrameRef.current); bottomReturnFrameRef.current = 0;
      // Keep the current anchor until an actual scroll replaces it.
      if (delta < 0 || !presenting) followOutputRef.current = false;
    };
    const handleWheel = (event: WheelEvent) => { startManualScroll(event.target, event.deltaY); };
    const handleBackToTop = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest(".back-to-top-button")) return;
      cancelAnimationFrame(bottomReturnFrameRef.current); bottomReturnFrameRef.current = 0;
      followOutputRef.current = false;
    };
    const handleTouchStart = (event: TouchEvent) => { touchY = event.touches[0]?.clientY || 0; };
    const handleTouchMove = (event: TouchEvent) => {
      const next = event.touches[0]?.clientY || touchY;
      startManualScroll(event.target, touchY - next);
      touchY = next;
    };
    const handleKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest("input,textarea,select"))) return;
      if (event.key === " " && event.target instanceof Element && event.target.closest("button,a")) return;
      if (["ArrowUp", "PageUp", "Home"].includes(event.key) || event.key === " " && event.shiftKey) startManualScroll(event.target, -1);
      else if (["ArrowDown", "PageDown", "End", " "].includes(event.key)) startManualScroll(event.target, 1);
    };

    function handleScroll() {
      const remaining = document.documentElement.scrollHeight - window.scrollY - window.innerHeight;

      const currentScrollY = window.scrollY;
      const delta = currentScrollY - scrollYRef.current;
      const maximum = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const clamped = scrollYRef.current > maximum + 1 && Math.abs(currentScrollY - maximum) <= 1;
      scrollYRef.current = currentScrollY;
      updateBottomDistance();
      if (bottomReturnFrameRef.current) { travel = 0; direction = 0; return; }
      // A shorter document can clamp the viewport upward without user input.
      if (delta < -1 && !clamped) followOutputRef.current = false;
      else if (presenting && delta > 0 && remaining <= 2) followOutputRef.current = true;
      if (followOutputRef.current) readingAnchorRef.current = null;
      else if (Math.abs(delta) >= 1 && workspaceRef.current) {
        readingAnchorRef.current = captureRagReadingAnchor(workspaceRef.current);
      }

      // Focusing a sticky composer can itself scroll the page in WebKit. Do not
      // hide and blur the field while the user is trying to enter a follow-up.
      if (remaining < 160 || Boolean(question.trim()) || generating || document.activeElement === textareaRef.current) {
        travel = 0;
        setComposerHidden(false);
        return;
      }

      if (Math.abs(delta) < 2) return;
      const nextDirection = delta > 0 ? 1 : -1;
      if (nextDirection !== direction) {
        direction = nextDirection;
        travel = 0;
      }
      travel += Math.abs(delta);
      if (travel < 48) return;

      const shouldHide = nextDirection < 0;
      setComposerHidden(shouldHide);
      travel = 0;
    }
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("click", handleBackToTop, true);
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("keydown", handleKey);
    window.addEventListener("resize", updateBottomDistance);
    return () => {
      window.removeEventListener("click", handleBackToTop, true);
      window.removeEventListener("scroll", handleScroll); window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart); window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", updateBottomDistance);
    };
  }, [enabled, generating, presenting, question, updateBottomDistance]);

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (!canAsk) return;
    if (!enabled || disabled || !question.trim() || generating || questionEdit) return;
    followOutputRef.current = true;
    onSubmit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  async function copyMessage(message: RagChatMessage) {
    const content = message.role === "user" ? message.content : stripRagCitationLabels(message.content);

    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
      await navigator.clipboard.writeText(content);
    } catch {
      const textarea = document.createElement("textarea");
      textarea.value = content;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }

    setCopiedMessageId(message.id);
    if (copyResetTimerRef.current) clearTimeout(copyResetTimerRef.current);
    copyResetTimerRef.current = setTimeout(() => setCopiedMessageId(null), 1600);
  }

  const openCitation = useCallback((messageId: string, citation: RagCitation, target: HTMLButtonElement, quote?: string) => {
    followOutputRef.current = false;
    readingAnchorRef.current = null;
    historySnapshot.current = sourcePosition(messageId, citation.sourceId, target);
    onCitation(citation, quote);
  }, [onCitation]);

  const preserveSourceScroll = (followAtBottom: boolean) => {
    followOutputRef.current = followAtBottom && document.documentElement.scrollHeight - window.scrollY - window.innerHeight <= 32;
    if (followOutputRef.current) readingAnchorRef.current = null;
  };

  // Bottom ownership survives completion until the reader acts on the conversation.
  const releaseFollowing = (event: { target: EventTarget | null }) => {
    if (event.target instanceof Element && event.target.closest(".rag-conversation")) followOutputRef.current = false;
  };
  const timeSeparators = ragTimeSeparators(messages.map(message => message.id), messageTimes || new Map());

  const modelControls = modelPicker && <>
    {modelPicker.models.length > 0 && <select aria-label="问答模型" value={modelPicker.selected}
      onChange={event => modelPicker.select(event.target.value)} disabled={generating || modelPicker.loading}>
      {!modelPicker.selected && <option value="" disabled>选择模型</option>}
      {modelPicker.models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
    </select>}
    <button type="button" className={modelPicker.models.length ? "button icon-only" : "button secondary"}
      aria-label="刷新模型与额度" title="刷新模型与额度" disabled={generating || modelPicker.loading} onClick={modelPicker.refresh}>
      <RotateCcw size={16} />{!modelPicker.models.length && "刷新模型与额度"}
    </button>
    {canAsk && modelPicker.remaining !== null && <span className="rag-model-balance" role="status">{modelPicker.issue || "本月可用额度：" + formatPlatformCredit(modelPicker.remaining)}</span>}
  </>;
  const showNoticeBelow = hasMessages || Boolean(questionEdit?.orphaned);
  const notice = availability && <WorkspaceState
    kind={availability.title ? "empty" : "loading"}
    icon={availability.title ? MessageSquareText : undefined}
    layout={showNoticeBelow ? "compact" : "module"}
    className={showNoticeBelow ? "rag-service-notice" : "rag-empty"}
    title={availability.title || "正在检查问答服务"}
    description={showNoticeBelow ? undefined : availability.description}
    actions={(availability.title || generating) && <>
      {availability.actions}
      {modelControls}
      {generating && <button type="button" className="button secondary" onClick={onStop}>停止生成</button>}
    </>}
  />;

  return (<>
    {enabled && <PageToolbar className="reader-toolbar-qa">
      <div className="module-title-block"><div className="reader-heading-row"><h2>知识问答</h2></div></div>
      <div className="reader-controls">{onOpenLog && <button className="button secondary" type="button" onClick={onOpenLog}><FileText size={15} />日志</button>}</div>
    </PageToolbar>}
    <div onPointerDownCapture={releaseFollowing} onKeyDownCapture={releaseFollowing} ref={workspaceRef} data-history-paginated={Boolean(history?.window?.paginated)} className={`rag-workspace${messages.length > 0 ? " has-messages" : ""}`} hidden={!enabled}>
      <div className="rag-feedback">{feedback}</div>
      <div className="rag-conversation" aria-live="polite">
        <RagHistoryNavigation history={history} snapshot={historySnapshot} root={workspaceRef} messages={messages} navigationToken={sessionNavigationToken} enabled={enabled}
          onNavigate={() => { followOutputRef.current = false; readingAnchorRef.current = null; }} />
        {questionEdit?.orphaned && <div className="rag-question-editor" role="alert">
          <div className="rag-message-state error">原问题已不在当前会话中，修改稿仍保留。</div>
          <textarea readOnly={!canAsk} aria-label="保留的修改稿" value={questionEdit.body} maxLength={2000}
            disabled={generating || answerActionBusy} onChange={event => onQuestionEditChange?.(event.target.value)} />
          <div className="rag-question-edit-actions"><button className="button secondary" type="button" onClick={() => void copyMessage({ id: questionEdit.id, role: "user", content: questionEdit.body })}>复制修改稿</button><button className="button secondary" type="button" onClick={onCancelQuestionEdit}>取消编辑</button></div>
        </div>}
        {initializing && messages.length === 0 ? (
          <WorkspaceState kind="loading" title="正在加载历史问答" className="rag-empty" />
        ) : messages.length === 0 && historyUnavailable ? null : !showNoticeBelow && notice ? notice : !showNoticeBelow ? (
          <WorkspaceState
            kind="empty"
            icon={MessageSquareText}
            title={noLogs ? "还没有学习日志" : "从学习日志中查找答案"}
            description={noLogs ? "保存第一篇日志后，就可以针对其中的内容提问。" : "从回答中可以回到引用的日志小节。"}
            layout="module"
            className="rag-empty workspace-onboarding"
            actions={noLogs ? onOpenLog && <button className="button primary" type="button" onClick={onOpenLog}>前往日志</button> : !question.trim() && <div className="onboarding-questions" role="group" aria-label="示例问题">
              {[
                "帮我回顾最近记录的主要内容。",
                "哪些记录讨论了同一个主题？",
                "我记录过哪些尚未解决的问题？"
              ].map(example => <button className="button secondary rag-example-question" type="button" key={example} disabled={composerDisabled}
                onClick={() => { onQuestionChange(example); textareaRef.current?.focus(); }}>{example}</button>)}
            </div>}
          />
        ) : (
          <div className="rag-message-list">
            {messages.map((message, index) => (
              <Fragment key={message.id}>
              {timeSeparators.has(message.id) && <div className="rag-time-separator" role="separator"><time dateTime={timeSeparators.get(message.id)!.time} title={new Date(timeSeparators.get(message.id)!.time).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai", hour12: false })}>{timeSeparators.get(message.id)!.label}</time></div>}
              <article data-rag-message-id={message.id} className={`rag-message rag-message-${message.role}`}>
                {message.role === "assistant" ? (
                  <>
                    {message.content ? (
                      <div className="rag-answer">
                        <RagAnswerBody message={message} content={index === messages.length - 1 ? presented.content : message.content}
                          enabled={enabled} themeMode={themeMode} onCitation={openCitation} />
                      </div>
                    ) : message.status === "streaming" ? (
                      <div className="rag-answer-pending" role="status">
                        <LoaderCircle size={15} aria-hidden="true" />
                        <span>{stage || "正在准备回答"}</span>
                      </div>
                    ) : null}
                    {message.status === "error" && (
                      <div className="rag-message-state error" role="alert">
                        <CircleAlert size={15} aria-hidden="true" />
                        <span>{message.error || "回答生成失败"}</span>
                        {canAsk && (message.canRetry ?? index === messages.length - 1) && (
                          <button type="button" onClick={() => onRegenerate(message.id)} disabled={generating || disabled || !!question.trim() || message.canRetry === false}>
                            <RotateCcw size={13} />
                            重试
                          </button>
                        )}
                      </div>
                    )}
                    {message.status === "stopped" && (
                      <div className="rag-message-state note" role="status">
                        <span>生成已停止</span>
                        {canAsk && (message.canRetry ?? index === messages.length - 1) && (
                          <button type="button" onClick={() => onRegenerate(message.id)} disabled={generating || disabled || !!question.trim() || message.canRetry === false}>
                            <RotateCcw size={13} />
                            重新生成
                          </button>
                        )}
                      </div>
                    )}
                    {message.groundingWarning && (
                      <div className="rag-grounding-warning">
                        <CircleAlert size={14} />
                        {message.groundingWarning}
                      </div>
                    )}
                    <RagSources key={message.id} messageId={message.id} periodLabel={message.periodLabel} citations={message.citations || []}
                      initialView={history?.sourceViews.get(message.id)} onView={view => history?.sourceViews.set(message.id, view)}
                      onOpen={openCitation} onDisclosure={preserveSourceScroll} />
                    {message.saveError && <div className="rag-message-state error" role="alert">{message.saveError}</div>}
                    {message.saving && <div className="rag-message-state note" role="status">正在保存问答历史…</div>}
                    {(message.content && message.status !== "streaming" || (message.versions?.length || 0) > 1) && (
                      <div className="rag-answer-actions">
                        {(message.versions?.length || 0) > 1 && <div className="rag-answer-versions" aria-label="回答版本">
                          <button type="button" aria-label="上一个回答版本" disabled={!message.versionIndex} onClick={() => { followOutputRef.current = false; onAnswerVersion(message.questionId!, message.versions![message.versionIndex! - 1]); }}><ChevronLeft size={14} /></button>
                          <span>{message.versionIndex! + 1} / {message.versions!.length}</span>
                          <button type="button" aria-label="下一个回答版本" disabled={message.versionIndex === message.versions!.length - 1} onClick={() => { followOutputRef.current = false; onAnswerVersion(message.questionId!, message.versions![message.versionIndex! + 1]); }}><ChevronRight size={14} /></button>
                        </div>}
                        {message.content && <>
                        <button type="button" onClick={() => void copyMessage(message)}>
                          {copiedMessageId === message.id ? <Check size={14} /> : <Copy size={14} />}
                          {copiedMessageId === message.id ? "已复制" : "复制"}
                        </button>
                        {canAsk && (message.canRegenerate ?? index === messages.length - 1) && (
                          <button type="button" onClick={() => onRegenerate(message.id)} disabled={generating || disabled || !!question.trim()}>
                            <RotateCcw size={14} />
                            重新生成
                          </button>
                        )}
                        </>}
                        {message.canSave && <button type="button" disabled={answerActionBusy} onClick={() => onSaveAnswer(message.taskId!)}>重试保存</button>}
                        {message.canDiscard && <button type="button" disabled={answerActionBusy} onClick={() => onDiscardAnswer(message.taskId!)}>放弃此结果</button>}
                      </div>
                    )}
                  </>
                ) : (
                  questionEdit?.id === message.id ? <form className="rag-question-editor" onSubmit={event => { event.preventDefault(); followOutputRef.current = true; onSendQuestionEdit?.(); }}>
                    <textarea readOnly={!canAsk} autoFocus aria-label="编辑问题" value={questionEdit.body} maxLength={2000} disabled={generating || answerActionBusy}
                      onChange={event => onQuestionEditChange?.(event.target.value)} />
                    <div className="rag-question-edit-actions"><button className="button secondary" type="button" disabled={generating || answerActionBusy} onClick={onCancelQuestionEdit}>取消</button>
                      {canAsk && <button className="button primary" type="submit" disabled={disabled || generating || answerActionBusy || !questionEdit.body.trim()}>发送</button>}</div>
                  </form> : <>
                    <p>{message.content}</p>
                    <div className="rag-answer-actions rag-user-actions">
                      <button type="button" aria-label="复制问题" onClick={() => void copyMessage(message)}>{copiedMessageId === message.id ? <Check size={14} /> : <Copy size={14} />}{copiedMessageId === message.id ? "已复制" : "复制"}</button>
                      {canAsk && <button type="button" aria-label="编辑此问题" disabled={!questionEditing || !editableQuestionIds.includes(message.id) || disabled || generating}
                        title={questionEditing ? "修改此问题并重新回答" : "当前会话暂不可修改问题"}
                        onClick={() => { followOutputRef.current = false; readingAnchorRef.current = null;
                          scrollYRef.current = window.scrollY; onBeginQuestionEdit?.(message.id); }}><Pencil size={14} />编辑</button>}
                    </div>
                  </>
                )}
              </article>
              </Fragment>
            ))}
          </div>
        )}
      </div>

      <div className={`rag-composer-slot${canAsk && composerHidden ? " is-hidden" : ""}`}>
        {awayFromBottom && !initializing && <button className={`rag-scroll-bottom${presenting ? " is-generating" : ""}`} type="button" title="回到底部" aria-label="回到底部"
          onMouseDown={event => event.preventDefault()}
          onClick={returnToBottom}><span className="rag-scroll-busy" aria-hidden="true"><span /><span /><span /></span><ArrowDown className="rag-scroll-arrow" size={18} aria-hidden="true" /></button>}
      {canAsk ? <form className={`rag-composer${composerHidden ? " is-hidden" : ""}`} onSubmit={submit} ref={composerRef}>
        <textarea
          ref={textareaRef}
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={viewingPreviousAnswer ? "继续提问将依据当前所选回答" : "询问学习日志中的内容"}
          aria-label="输入知识库问题"
          rows={1}
          disabled={composerDisabled}
          onFocus={() => setComposerHidden(false)}
        />
        <div className={modelPicker ? "rag-hosted-controls" : "rag-local-controls"}>
          {modelControls}
          <div className="rag-answer-mode" role="group" aria-label="回答知识范围">
            <button
              type="button"
              className={answerMode === "logs_only" ? "active" : ""}
              onClick={() => onAnswerModeChange("logs_only")}
              disabled={composerDisabled}
            >
              仅依据日志
            </button>
            <button
              type="button"
              className={answerMode === "logs_and_general" ? "active" : ""}
              onClick={() => onAnswerModeChange("logs_and_general")}
              disabled={composerDisabled}
            >
              日志 + 通用知识
            </button>
          </div>
        </div>
        {generating ? (
          <button className="rag-send stop" type="button" onClick={onStop} title="停止生成" aria-label="停止生成">
            <Square size={15} fill="currentColor" />
          </button>
        ) : (
          <button className="rag-send" type="submit" disabled={disabled || !question.trim() || Boolean(questionEdit)} title="发送问题" aria-label="发送问题">
            <Send size={17} />
          </button>
        )}
      </form> : showNoticeBelow && notice}
      </div>
    </div>
  </>);
}
