import {
  BackToTopControl, ContentLoadingState, EmptyState, FrameAction, InlineStatus, LoadFailure,
  LoadingHintAnchor, LoadingHintPlacement, ModulePageHeader, READING_MAX_WIDTH, ToolbarAction, WORKSPACE_TIPS,
  WorkspaceBreakpoint, appFeedback, textNavigationKey, workspaceKey, workspaceSansFamily
} from '@study-log/arkui';
import { AiSetupHint } from '../../app/components/AiSetupHint';
import { KeyCode, inputDevice } from '@kit.InputKit';
import { MarkdownReader } from '../../common/ui/MarkdownReader';
import { apiClient } from '../../common/network/ApiClient';
import { activeInstance } from '../../common/network/InstanceConfig';
import { PlatformModel as QaPlatformModel } from '../../common/network/PlatformModelAccess';
import { RagChatMessage, RagCitation, RagSessionSummary } from './QaModels';
import { QaSessionController, QaQuestionEdit } from './QaSessionController';
import { createQaTaskConnection } from './QaTaskConnection';
import { QaAnswerMessage, qaPeriodLabel } from './QaTaskModels';
import { QaHistoryPresentation } from './QaHistory';
import { pasteboard } from '@kit.BasicServicesKit';
import { formatPlatformCredit } from '../../common/ui/PlatformCredit';

interface QaRenderMessage {
  periodLabel?: string;
  id: string;
  copied?: boolean;
  citations?: RagCitation[];
  versions?: string[];
  versionIndex?: number;
  canRegenerate?: boolean;
  saveError?: string;
  canSave?: boolean;
  canRetry?: boolean;
  canDiscard?: boolean;
  role: string;
  content: string;
  status?: string;
  stage?: string;
  failure?: string;
  attemptId?: string;
  groundingWarning?: string;
  timeLabel?: string;
  timeTitle?: string;
  canEdit?: boolean;
  editSupported?: boolean;
  editBusy?: boolean;
  editNeedsReview?: boolean;
  editOrphan?: boolean;
  editContent?: string;
  editError?: string;
  editToken?: string;
  editRevision?: number;
  documentKey?: string;

}

@Component
export struct QaPage {
  @Prop @Watch('topRequested') topRevision: number = 0;

  private topRequested(): void {
    if (this.topRevision > 0) this.scrollToTopRequestRevision++;
  }
  @Prop @Watch('workspaceLayoutChanged') workspaceLayoutRevision: number = 0;
  onWorkspaceLayoutReady: () => void = () => {};
  onBeforeSessionChange: () => Promise<void> = async () => {};
  onLoadingHintChange: (placement: LoadingHintPlacement) => void = () => {};
  onSessionReady: () => void = () => {};
  onWorkspaceKey: (event: KeyEvent) => boolean = () => false;

  private workspaceLayoutChanged(): void {
    if (this.data.messages.length === 0) this.onWorkspaceLayoutReady();
  }
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @Prop themePreference: string = 'system';
  @Prop workspaceActive: boolean = true;
  @Prop @Watch('configurationChanged') configured: boolean = false;
  @Prop navigationSessionId: string = '';
  @Prop @Watch('navigationRequestChanged') navigationRequestRevision: number = 0;
  @Prop @Watch('discardRequested') discardRevision: number = 0;
  @Prop deletedSessionId: string = '';
  @Prop @Watch('sessionDeleted') deletedSessionRevision: number = 0;
  @Prop @Watch('questionFocusRequestChanged') questionFocusRevision: number = 0;
  onSessionsChange: (sessions: RagSessionSummary[]) => void = () => {};
  onTaskSessionsChange: (sessions: RagSessionSummary[]) => void = () => {};
  onSessionsError: (message: string) => void = () => {};
  onActiveSessionChange: (id: string) => void = () => {};
  onBusyChange: (busy: boolean) => void = () => {};
  onGeneratingSessionChange: (id: string) => void = () => {};
  onDraftChange: (dirty: boolean) => void = () => {};
  onPendingChange: (pending: boolean) => void = () => {};
  onQuestionEditsChange: (dirty: boolean) => void = () => {};
  onCitation: (date: string, heading: string, headingIndex: number, evidence: string) => void = () => {};
  onScrollStateChange: (scrolled: boolean) => void = () => {};
  onOpenLog: () => void = () => {};
  onOpenAiSettings: () => void = () => {};
  @State private data: QaSessionController = new QaSessionController(apiClient, {
    onSessionsChange: (sessions: RagSessionSummary[]) => this.onSessionsChange(sessions),
    onTasksChange: (sessions: RagSessionSummary[]) => this.onTaskSessionsChange(sessions),
    onQuestionChange: (question: string) => this.onDraftChange(!!question.trim()),
    onSessionsError: (message: string) => this.onSessionsError(message),
    onActiveSessionChange: (id: string) => this.onActiveSessionChange(id),
    onBusyChange: (busy: boolean) => {
      if (busy) this.onDraftChange(false);
      this.onGeneratingSessionChange(busy ? (this.data.sessionId || this.navigationSessionId) : '');
      this.onBusyChange(busy);
    },
    onPendingChange: (pending: boolean) => this.onPendingChange(pending),
    onQuestionEditsChange: (dirty: boolean) => this.onQuestionEditsChange(dirty),
    onSessionReady: () => this.onSessionReady(),
    onBeforeSessionChange: () => this.onBeforeSessionChange(),
    resetComposerScroll: () => this.resetComposerScroll(),
    isConfigured: () => this.configured,
    beforeSend: () => { this.followAnswer = true; this.onDraftChange(false); this.getUIContext().getFocusController().clearFocus(); },
    showComposer: () => this.setComposerHidden(false),
    afterFrame: (action: () => void) => this.getUIContext().postFrameCallback(new FrameAction(action))
  }, createQaTaskConnection());
  @State private composerHidden: boolean = false;
  @State private composerHeight: number = 132;
  @State private contentViewportWidth: number = 0;
  @State private readerScrollOffset: number = 0;
  @State private readerScrollProgress: number = 0;
  @State private readerScrollRemaining: number = 0;
  @State private pointerHoverSupported: boolean = false;
  @State private bottomControlHovered: boolean = false;
  @State private bottomControlFocused: boolean = false;
  @State private bottomBusyPhase: boolean = false;
  private pointerRevision: number = 0;
  private pointerListening: boolean = false;
  private pointerChanged: () => void = () => { this.detectHoverPointer(); };
  @State private scrollToTopRequestRevision: number = 0;
  @State private answerVersionRevision: number = 0;
  @State private smoothReturnToBottom: boolean = false;
  private returningToBottom: boolean = false;
  @State private copiedAnswerId: string = '';
  @State private questionFocused: boolean = false;
  @State private followAnswer: boolean = true;
  private composingQuestion: boolean = false;
  private questionController: TextAreaController = new TextAreaController();
  private questionSelectionStart: number = 0;
  private questionSelectionEnd: number = 0;
  @State private topDividerOffset: number = 0;
  private lastScrollY: number = 0;
  private scrollTravel: number = 0;
  private scrollDirection: number = 0;

  private isLargeWorkspace(): boolean {
    return this.workspaceBreakpoint === WorkspaceBreakpoint.LARGE ||
      this.workspaceBreakpoint === WorkspaceBreakpoint.EXTRA_LARGE;
  }

  @StorageLink('workspaceForeground') @Watch('foregroundChanged') appForeground: boolean = true;
  private foregroundChanged(): void { this.data.setForeground(this.appForeground); if (this.appForeground) void this.data.loadPlatformModels(); }

  aboutToAppear(): void {
    this.data.platformAccounts = activeInstance.capabilities?.authentication?.accounts === true;
    this.observeHoverPointer(); this.data.setForeground(this.appForeground); this.data.activate();
    void this.data.loadPlatformModels();
  }

  private configurationChanged(): void {
    this.setComposerHidden(false);
    if (this.configured && this.data.taskMode && !this.data.taskReady) void this.data.refreshTasks();
  }

  private focusQuestion(): void {
    this.questionFocused = true;
    this.setComposerHidden(false);
  }

  private blurQuestion(): void {
    this.questionFocused = false;
    this.composingQuestion = false;
  }

  aboutToDisappear(): void { this.releaseHoverPointer(); this.data.dispose(); this.blurQuestion(); }

  private navigationRequestChanged(): void {
    if (this.navigationRequestRevision <= 0) return;
    if (this.navigationSessionId) this.data.openSession(this.navigationSessionId, true);
    else this.data.newSession();
  }

  private retrySession(): void {
    const id = this.data.failedSessionId;
    if (!id) return;
    if (!this.data.question.trim()) { this.data.openSession(id); return; }
    AlertDialog.show({ message: '问答输入尚未提交，确定切换会话吗？',
      primaryButton: { value: '继续编辑', action: () => {} },
      secondaryButton: { value: '放弃', fontColor: $r('app.color.error'), action: () => this.data.openSession(id, true) } });
  }

  private discardRequested(): void {
    this.onDraftChange(false);
    this.data.newSession();
  }

  private sessionDeleted(): void {
    if (this.deletedSessionId) this.data.forgetTaskSession(this.deletedSessionId);
  }

  private questionFocusRequestChanged(): void {
    if (this.questionFocusRevision <= 0) return;
    const focusRevision = this.questionFocusRevision;
    const sessionRevision = this.data.sessionRequestRevision;
    setTimeout(() => {
      if (this.data.pageDisposed || !this.workspaceActive || !this.data.canSendModel() || focusRevision !== this.questionFocusRevision ||
        sessionRevision !== this.data.sessionRequestRevision) return;
      focusControl.requestFocus('qa_question_input');
    }, 20);
  }

  private scheduleQuestionCaret(position: number): void {
    const revision = this.data.sessionRequestRevision;
    const question = this.data.question;
    setTimeout(() => {
      if (this.data.pageDisposed || !this.workspaceActive || !this.data.canSendModel() || revision !== this.data.sessionRequestRevision || question !== this.data.question) return;
      this.questionController.caretPosition(position);
    }, 0);
  }

  private useExampleQuestion(question: string): void {
    if (!this.data.canSendModel() || this.data.switchingSession || this.data.sending || this.data.question.trim() || this.composingQuestion) return;
    this.data.question = question;
    this.onDraftChange(true);
    this.setComposerHidden(false);
    this.getUIContext().getFocusController().requestFocus('qa_question_input');
    this.scheduleQuestionCaret(question.length);
  }

  private editFailedQuestion(id: string): void {
    const attempt = this.data.failedAttempt;
    if (!this.data.canSendModel() || !attempt || attempt.answerId !== id || this.data.switchingSession || this.data.sending) return;
    const restore = (): void => {
      if (!this.data.canSendModel() || this.data.failedAttempt !== attempt || this.data.switchingSession || this.data.sending) return;
      this.data.question = attempt.request.question;
      this.data.editingFailedId = id;
      this.data.answerMode = attempt.request.mode || 'logs_only';
      this.setComposerHidden(false);
      this.getUIContext().getFocusController().requestFocus('qa_question_input');
    };
    if (this.data.question.trim() && this.data.question !== attempt.request.question) {
      AlertDialog.show({ message: '输入框已有其他草稿，要替换为失败的问题吗？',
        primaryButton: { value: '保留草稿', action: () => {} },
        secondaryButton: { value: '替换草稿', action: restore } });
    } else restore();
  }

  private resetComposerScroll(): void {
    this.answerVersionRevision = 0;
    this.returningToBottom = false;
    this.lastScrollY = 0;
    this.scrollTravel = 0;
    this.scrollDirection = 0;
    this.readerScrollOffset = 0;
    this.readerScrollRemaining = 0;
    this.readerScrollProgress = 0;
    this.topDividerOffset = 0;
    this.onScrollStateChange(false);
    this.questionFocused = false;
    this.setComposerHidden(false);
  }

  private setComposerHidden(hidden: boolean): void {
    if (this.composerHidden === hidden) return;
    this.composerHidden = hidden;
  }

  private handleReaderScroll(yOffset: number, layoutChange: boolean = false): void {
    this.readerScrollOffset = Math.max(0, yOffset);
    this.onScrollStateChange(this.topDividerOffset > 0 && this.readerScrollOffset >= this.topDividerOffset - 0.5);
    if (this.returningToBottom) {
      this.lastScrollY = yOffset;
      this.scrollTravel = 0;
      this.scrollDirection = 0;
      return;
    }
    if (layoutChange) {
      this.lastScrollY = yOffset;
      return;
    }
    if (this.data.sending && yOffset < this.lastScrollY - 2) this.followAnswer = false;
    if (this.readerScrollOffset <= 8) {
      this.lastScrollY = yOffset;
      this.scrollTravel = 0;
      this.scrollDirection = 0;
      this.setComposerHidden(false);
      return;
    }
    if (this.questionFocused || this.data.question.trim() || this.data.sending) {
      this.setComposerHidden(false);
      this.lastScrollY = yOffset;
      this.scrollTravel = 0;
      return;
    }
    const delta = yOffset - this.lastScrollY;
    this.lastScrollY = yOffset;
    if (Math.abs(delta) < 2) return;
    const nextDirection = delta > 0 ? 1 : -1;
    if (nextDirection !== this.scrollDirection) {
      this.scrollDirection = nextDirection;
      this.scrollTravel = 0;
    }
    this.scrollTravel += Math.abs(delta);
    if (this.scrollTravel < 48) return;
    this.setComposerHidden(nextDirection < 0);
    this.scrollTravel = 0;
  }

  private backToTopVisible(): boolean {
    return !this.data.historyWindow?.paginated && this.data.messages.length > 0 && this.readerScrollOffset > 8 && !this.questionFocused && !this.data.sending;
  }

  private handleReaderProgress(progress: number): void {
    this.readerScrollProgress = progress;
  }

  private handleReaderRemaining(remaining: number): void {
    this.readerScrollRemaining = remaining;
    if (remaining <= 2) {
      this.returningToBottom = false;
      if (this.readerScrollOffset > 8) this.setComposerHidden(false);
    }
  }

  private observeHoverPointer(): void {
    try { inputDevice.on('change', this.pointerChanged); this.pointerListening = true; } catch (_) {}
    this.detectHoverPointer();
  }

  private releaseHoverPointer(): void {
    this.pointerRevision++;
    if (this.pointerListening) {
      try { inputDevice.off('change', this.pointerChanged); } catch (_) {}
      this.pointerListening = false;
    }
  }

  private async detectHoverPointer(): Promise<void> {
    const revision = ++this.pointerRevision;
    try {
      const ids = await inputDevice.getDeviceList();
      let supported = false;
      for (const id of ids) {
        const device = await inputDevice.getDevice(id);
        if (device.sources.some((source: inputDevice.SourceType) => ['mouse', 'touchpad', 'trackball'].includes(source))) supported = true;
      }
      if (revision === this.pointerRevision) this.pointerHoverSupported = supported;
    } catch (_) { if (revision === this.pointerRevision) this.pointerHoverSupported = false; }
  }

  private bottomControlBusy(): boolean {
    return this.data.sending && this.pointerHoverSupported && !this.bottomControlHovered && !this.bottomControlFocused;
  }

  private pauseAnswerFollow(): void {
    // The reader stays mounted while a cited source is open, including during streaming.
    this.followAnswer = false;
    this.returningToBottom = false;
  }

  private scrollToBottomVisible(): boolean {
    return this.hasConversation() && !this.data.sessionLoading && this.readerScrollRemaining > 32;
  }

  private scrollToBottom(): void {
    this.returningToBottom = true;
    this.smoothReturnToBottom = true;
    this.followAnswer = true;
    this.answerVersionRevision += 1;
  }

  @Builder
  private qaScrollToBottomButton() {
    if (this.scrollToBottomVisible()) {
      Button({ type: ButtonType.Normal }) {
        Stack() {
          if (this.bottomControlBusy()) {
            Row({ space: 3 }) {
              ForEach([0, 1, 2], (index: number) => {
                Circle().width(3).height(3).fill($r('app.color.body'))
                  .opacity(this.bottomBusyPhase ? 1 : 0.4)
                  .translate({ y: this.bottomBusyPhase ? -1 : 0 })
                  .animation({ duration: 500, delay: index * 120, iterations: -1, playMode: PlayMode.Alternate, curve: Curve.EaseInOut })
              })
            }.onAppear(() => this.bottomBusyPhase = true).onDisAppear(() => this.bottomBusyPhase = false)
          } else SymbolGlyph($r('sys.symbol.arrow_down')).fontSize(18).fontColor([$r('app.color.body')])
        }.width(36).height(36).borderRadius(18).backgroundColor($r('app.color.canvas'))
          .border({ width: 0.5, color: $r('app.color.hairline') })
      }
      .width(44).height(44).padding(0).borderRadius(22)
      .backgroundColor(Color.Transparent).stateEffect(false)
      .id('qa_scroll_to_bottom').accessibilityText('回到底部').bindTips('回到底部', WORKSPACE_TIPS)
      .position({ left: '50%', bottom: (this.hideComposer() ? 0 : this.composerHeight) + 8 }).translate({ x: -22 })
      .onHover((hovered: boolean) => this.bottomControlHovered = hovered)
      .onFocus(() => this.bottomControlFocused = true)
      .onBlur(() => this.bottomControlFocused = false)
      .onDisAppear(() => { this.bottomControlHovered = false; this.bottomControlFocused = false; })
      .onClick(() => this.scrollToBottom())
    }
  }

  @Builder
  private qaBackToTopButton() {
    Stack() {
      BackToTopControl({
        visible: this.backToTopVisible(),
        progress: this.readerScrollProgress,
        scrollOffset: this.readerScrollOffset,
        onBackToTop: () => {
          this.setComposerHidden(false);
          this.scrollToTopRequestRevision += 1;
        }
      })
    }
    .width(48)
    .height(48)
    .hitTestBehavior(HitTestMode.Transparent)
    .margin({ right: this.isLargeWorkspace() ? 24 : 14, bottom: this.isLargeWorkspace() ? 24 : 14 })
    .translate({ y: this.isLargeWorkspace() || this.hideComposer() ? 0 : -this.composerHeight })
    .animation({ duration: 140, curve: Curve.Ease })
    .zIndex(4)
  }

  private historyPayload(): string {
    const history: QaHistoryPresentation = { window: this.data.historyWindow, loading: this.data.historyLoading,
      error: this.data.historyError, key: this.data.sessionDocumentKey, hover: this.pointerHoverSupported && this.isLargeWorkspace() };
    return JSON.stringify(history);
  }

  private conversationPayload(): string {
    const edit = this.data.questionEdit();
    const editRevision = this.data.questionEditRevision;
    const canAsk = this.canAsk();
    let previousTime: number = 0;
    const messages: QaRenderMessage[] = this.data.visibleAnswerMessages().map((message: QaAnswerMessage): QaRenderMessage => ({
      periodLabel: qaPeriodLabel(message.periodScope),
      id: message.id, copied: this.copiedAnswerId === message.id, citations: message.citations, versions: message.versions, versionIndex: message.versionIndex,
      canRegenerate: message.canRegenerate, saveError: message.saveError, canSave: message.canSave, canRetry: message.canRetry, canDiscard: message.canDiscard,
      role: message.role,
      timeTitle: message.questionCreatedAt || '',
      timeLabel: message.role === 'user' ? this.questionTimeLabel(message.questionCreatedAt, previousTime,
        (time: number) => previousTime = time) : '',
      canEdit: this.workspaceActive && message.role === 'user' && this.data.canEditQuestion(message.id),
      editSupported: canAsk && message.role === 'user' && this.data.questionEditingSupported(),
      editBusy: !canAsk || !this.workspaceActive || this.data.sending || this.data.taskSaving,
      editNeedsReview: edit?.messageId === message.id && (!edit.baseVersion || edit.baseVersion !== this.data.sessionVersion || !!edit.error),
      editContent: edit?.messageId === message.id ? edit.content : undefined,
      editError: edit?.messageId === message.id ? edit.error : undefined,
      editToken: edit?.messageId === message.id ? edit.token : undefined,
      editRevision,
      documentKey: this.data.sessionDocumentKey,
      content: message.role === 'user' ? message.content : this.answerMarkdown(message),
      status: message.status,
      stage: message.role === 'assistant' && message.status === 'streaming' ? this.data.statusText : '',
      failure: this.data.failedAttempt?.answerId === message.id ? this.data.errorMessage : '',
      attemptId: this.data.failedAttempt?.answerId === message.id && (canAsk || this.data.failedAttempt.saveOnly) ? message.id : '',
      groundingWarning: message.groundingWarning
    }));
    this.data.orphanQuestionEdits().forEach((draft: QaQuestionEdit): void => {
      messages.push({ id: draft.messageId, role: 'user', content: draft.content, copied: this.copiedAnswerId === draft.messageId,
        editContent: draft.content, editToken: draft.token, editOrphan: true, editRevision,
        editBusy: !canAsk || !this.workspaceActive || this.data.sending || this.data.taskSaving,
        editError: draft.error || '原问题已不在当前会话中，编辑稿仍保留，可复制或取消', documentKey: this.data.sessionDocumentKey });
    });
    return JSON.stringify(messages);
  }

  private hideComposer(): boolean { return this.composerHidden && this.canAsk(); }

  private canAsk(): boolean {
    return this.configured && (!this.data.taskMode || this.data.taskReady) && this.data.canSendModel();
  }

  private hasConversation(): boolean { return this.data.messages.length > 0 || this.data.orphanQuestionEdits().length > 0; }

  private questionTimeLabel(createdAt: string | undefined, previous: number, remember: (time: number) => void): string {
    if (!createdAt) return '';
    const date = new Date(createdAt), time = date.getTime();
    if (!Number.isFinite(time)) return '';
    remember(time);
    const display = new Date(time + 8 * 60 * 60 * 1000);
    const sameDay = previous && Math.floor((previous + 8 * 60 * 60 * 1000) / 86400000) === Math.floor(display.getTime() / 86400000);
    if (sameDay && time - previous < 30 * 60 * 1000) return '';
    const clock = `${String(display.getUTCHours()).padStart(2, '0')}:${String(display.getUTCMinutes()).padStart(2, '0')}`;
    if (sameDay) return clock;
    const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const days = Math.floor(now.getTime() / 86400000) - Math.floor(display.getTime() / 86400000);
    const day = days === 0 ? '今天' : days === 1 ? '昨天' : days > 1 && days < 7 ?
      `星期${'日一二三四五六'.charAt(display.getUTCDay())}` :
      `${display.getUTCFullYear() === now.getUTCFullYear() ? '' : `${display.getUTCFullYear()}年`}${display.getUTCMonth() + 1}月${display.getUTCDate()}日`;
    return `${day} ${clock}`;
  }

  private answerMarkdown(message: RagChatMessage): string {
    let content = message.content;
    (message.citations || []).forEach((citation: RagCitation) => {
      if (!citation.date) return;
      const headingIndex = citation.headingIndex === undefined || citation.headingIndex === null ? -1 : citation.headingIndex;
      const token = `{{study-log-citation:${encodeURIComponent(citation.sourceId)}|${encodeURIComponent(citation.date)}|${headingIndex}|${encodeURIComponent(citation.heading || '')}}}`;
      content = content.split(`[${citation.sourceId}]`).join(token);
    });
    return content;
  }

  private sendQuestion(): void {
    if (!this.data.viewingPreviousAnswer()) {
      this.data.send();
      return;
    }
    const session = this.data.sessionId, question = this.data.question;
    const selected = this.data.answerMessages().slice(-1)[0]?.id;
    AlertDialog.show({ title: '使用这个版本追问？', message: '发送后，这个版本将成为上一问的回答，后续追问会以它为准。',
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: { value: '使用此版本', action: () => {
        if (session === this.data.sessionId && question === this.data.question &&
          selected === this.data.answerMessages().slice(-1)[0]?.id) this.data.send();
      } } });
  }

  private openAnswerSource(message: QaAnswerMessage, target: string): void {
    const parts = target.split(':');
    const matches = (message.citations || []).filter((item: RagCitation) => item.sourceId === parts[0]);
    if (matches.length !== 1) {
      appFeedback.show('无法确认这条来源，请展开回答下方的来源核对', 'warning');
      return;
    }
    const source = matches[0], excerpt = source.excerpt || '';
    const start = Number(parts[1]), length = Number(parts[2]);
    const quote: string | null = start === -1 ? '' :
      start >= 0 && length > 0 && start + length <= excerpt.length ? excerpt.slice(start, start + length) : null;
    const evidence = JSON.stringify([excerpt, quote]);
    this.pauseAnswerFollow();
    this.onCitation(source.date || '', source.heading || '', source.headingIndex ?? -1, evidence);
  }

  private async answerAction(id: string, action: string, target: string): Promise<void> {
    const message = this.data.answerMessages().find((item: QaAnswerMessage) => item.id === id);
    if (!message) return;
    if (action === 'source' && message.role === 'assistant') {
      this.openAnswerSource(message, target);
    } else if (action === 'copy') {
      await this.copyQaText(message.id, message.content);
    } else if (message.role === 'user') {
      if (action === 'edit') { this.followAnswer = false; this.data.beginQuestionEdit(id); }
    } else if (action === 'version' && !this.data.taskSaving && message.questionId && message.versions?.includes(target)) {
      await this.data.selectAnswerVersion(message.questionId, target);
      this.answerVersionRevision += 1;
    }
    else if (action === 'regenerate') await this.data.regenerateAnswer(id);
    else if (action === 'save' && message.taskId) await this.data.saveAnswer(message.taskId);
    else if (action === 'retry' && message.taskId) await this.data.retryAnswer(message.taskId);
    else if (action === 'discard' && message.taskId && message.canDiscard) {
      const taskId = message.taskId;
      AlertDialog.show({ message: '放弃这条未保存的回答？其他回答与已保存会话不受影响。',
        primaryButton: { value: '保留', action: () => {} },
        secondaryButton: { value: '放弃', action: () => this.data.discardTask(taskId) } });
    }
  }

  private async copyQaText(id: string, content: string): Promise<void> {
    try {
      await pasteboard.getSystemPasteboard().setData(pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, content));
      this.copiedAnswerId = id;
      setTimeout(() => { if (this.copiedAnswerId === id) this.copiedAnswerId = ''; }, 2000);
    } catch (_) { appFeedback.show('复制失败，请重试', 'error'); }
  }

  private composerHorizontalInset(): number {
    if (this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT) return 16;
    if (!this.isLargeWorkspace()) return 24;
    return Math.max(96, 24 + (this.contentViewportWidth - READING_MAX_WIDTH) / 2);
  }

  build() {
    Column() {
      if (this.isLargeWorkspace()) {
        ModulePageHeader({ title: '知识问答',
          headerId: 'desktop_page_qa', onOpenLog: this.onOpenLog })
      }
      if (this.configured && this.data.taskMode && this.data.taskError || this.data.noticeMessage ||
        !this.data.failedAttempt && !(this.data.failedSessionId && this.data.messages.length === 0) && this.data.errorMessage) {
        Column({ space: 0 }) {
          if (this.configured && this.data.taskMode && this.data.taskError) {
            InlineStatus({ compact: true, text: this.data.taskError, error: true, retry: true,
              onRetry: () => this.data.refreshTasks() })
          } else {
            InlineStatus({ compact: true, text: this.data.failedAttempt || (this.data.failedSessionId && this.data.messages.length === 0) ? '' : this.data.errorMessage,
              error: true, retry: this.data.failedSessionId.length > 0 && !this.data.sending,
              onRetry: () => this.retrySession() })
          }
          InlineStatus({ compact: true, text: this.data.noticeMessage, error: false })
        }.width('100%').id('qa_page_feedback')
      }
      Stack({ alignContent: Alignment.BottomEnd }) {
      Row() {
        Column() {
          Stack({ alignContent: Alignment.BottomEnd }) {
            if (this.data.messages.length > 0 &&
              (this.data.sessionLoading || this.data.pendingSessionKey.length > 0)) {
              LoadingHintAnchor({ loading: true, onChange: this.onLoadingHintChange })
                .hitTestBehavior(HitTestMode.None)
            }
            if (this.data.sessionLoading && !this.hasConversation()) {
              ContentLoadingState({ text: '正在加载会话…' }).padding({ bottom: this.composerHeight })
            } else if (this.data.failedSessionId && !this.hasConversation()) {
              Column() {
                LoadFailure({ title: '会话读取失败', message: this.data.errorMessage,
                  onRetry: () => this.retrySession() })
              }.width('100%').height('100%').padding({ bottom: this.composerHeight })
            } else if (!this.hasConversation() && !this.configured) {
              AiSetupHint({ emptyQuestion: true, message: this.data.platformAccounts ?
                '请联系管理员。已有问答仍可查看。' : '提问需要模型和日志检索服务。已有问答仍可查看。', onOpen: this.onOpenAiSettings })
            } else if (!this.hasConversation() && !this.canAsk()) {
              if (this.data.taskMode && !this.data.taskReady && !this.data.taskError || this.data.platformLoading) {
                ContentLoadingState({ text: '正在检查问答服务…' }).padding({ bottom: this.composerHeight })
              } else {
                EmptyState({ embedded: true, symbol: $r('sys.symbol.message'), title: '暂时无法提问',
                  description: '已有问答仍可查看。' }).height('100%').padding({ bottom: this.composerHeight })
              }
            } else if (!this.hasConversation()) {
              Column({ space: 12 }) {
                EmptyState({ embedded: true, symbol: $r('sys.symbol.message'), title: '关于日志，你想了解什么？', description: '从已有记录中回顾收获、查找线索。也可以选择下面的问题，修改后再发送。' })
                Column({ space: 8 }) {
                  ForEach(['帮我回顾最近记录的主要内容。', '哪些记录讨论了同一个主题？', '我记录过哪些尚未解决的问题？'], (question: string, index: number) => {
                    Button({ type: ButtonType.Normal }) {
                      Text(question).width('100%').fontSize(13).fontColor($r('app.color.body'))
                        .textAlign(TextAlign.Start)
                    }
                      .width('100%').constraintSize({ minHeight: 44 })
                      .backgroundColor($r('app.color.surface_soft'))
                      .padding({ left: 16, right: 16, top: 12, bottom: 12 })
                      .border({ width: 1, color: $r('app.color.hairline') })
                      .borderRadius(8)
                      .id(`qa_example_${index}`)
                      .enabled(!this.data.switchingSession && !this.data.sending && !this.data.question.trim())
                      .onClick(() => this.useExampleQuestion(question))
                  })
                }.width('100%').constraintSize({ maxWidth: 480 })
              }
              .width('100%')
              .height('100%')
              .justifyContent(FlexAlign.Center)
              .padding({ left: 24, right: 24, bottom: this.composerHeight })
            } else {
              MarkdownReader({
                onWorkspaceKey: (event: KeyEvent) => this.onWorkspaceKey(event),
                viewportRequestRevision: this.workspaceLayoutRevision,
                onViewportReady: this.onWorkspaceLayoutReady,
                onRenderReady: this.onWorkspaceLayoutReady,
                content: this.conversationPayload(),
                qaHistory: this.historyPayload(),
                onQaHistoryLoad: (id: string) => { this.followAnswer = false; this.data.loadEarlier(id); },
                onQaAnswerAction: (id: string, action: string, target: string) => this.answerAction(id, action, target),
                onQaQuestionEdit: (id: string, token: string, action: string, value: string) => {
                  if (!this.workspaceActive || this.data.questionEdit(id)?.token !== token) return;
                  if (action === 'cancel') this.data.cancelQuestionEdit(id);
                  else if (action === 'copy') this.copyQaText(id, this.data.questionEdit(id)!.content);
                  else if (action === 'review') this.data.reloadQuestionEdit(id);
                  else {
                    this.data.changeQuestionEdit(id, value);
                    if (action === 'send') this.data.submitQuestionEdit(id);
                  }
                },
                onQaAttemptAction: (id: string, action: string) => {
                  const attempt = this.data.failedAttempt;
                  if (!attempt || attempt.answerId !== id || this.data.switchingSession || this.data.sending) return;
                  if (action === 'retry') this.data.runAttempt(attempt);
                  else if (action === 'edit') this.editFailedQuestion(id);
                },
                documentKey: this.data.sessionDocumentKey,
                onRenderFailed: (documentKey: string) => {
                  if (documentKey !== this.data.pendingSessionKey) return;
                  this.data.pendingSessionKey = '';
                  this.data.failedSessionId = this.data.sessionId;
                  this.data.errorMessage = '会话内容渲染失败，请重试';
                  this.onSessionReady();
                },
                onContentRendered: (_content: string, documentKey: string) => {
                  if (!this.data.pendingSessionKey || documentKey !== this.data.pendingSessionKey) return;
                  this.data.pendingSessionKey = '';
                  this.onSessionReady();
                },
                contentMode: 'qa',
                contentBottomInset: this.composerHeight,
                fillAvailableWidth: true,
                followEnd: this.data.sending && this.followAnswer && !this.data.questionEdit()?.error,
                presentationFollowEnd: this.followAnswer && !this.data.questionEdit()?.error,
                onQaFollowStopped: () => { this.returningToBottom = false; this.followAnswer = false; },
                showBackToTop: false,
                trackScrollProgress: true,
                scrollToTopRequestRevision: this.scrollToTopRequestRevision,
                scrollToEndRequestRevision: this.answerVersionRevision,
                smoothScrollToEnd: this.smoothReturnToBottom,
                themePreference: this.themePreference,
                onScrollPosition: (yOffset: number, layoutChange: boolean) => this.handleReaderScroll(yOffset, layoutChange),
                onScrollProgress: (progress: number) => this.handleReaderProgress(progress),
                onScrollRemaining: (remaining: number) => this.handleReaderRemaining(remaining),
                onTopDividerPosition: (yOffset: number) => {
                  this.topDividerOffset = yOffset;
                  this.onScrollStateChange(yOffset > 0 && this.readerScrollOffset >= yOffset - 0.5);
                },
              })
                .width('100%')
                .height('100%')
            }

            Column({ space: 6 }) {
              if (!this.configured && this.hasConversation() && !this.data.sending) {
                AiSetupHint({ message: this.data.platformAccounts ? '问答服务暂不可用，请联系管理员。' : '问答服务尚未配置。',
                  onOpen: this.onOpenAiSettings })
                  .padding({ left: 12, right: 12, top: 8, bottom: 8 }).backgroundColor($r('app.color.canvas'))
              } else if (this.canAsk() || this.data.sending || this.configured && this.data.platformAccounts) {
                Column({ space: 8 }) {
                  if (this.configured && this.data.platformAccounts) {
                    Row({ space: 8 }) {
                      Select(this.data.platformModels.map((model: QaPlatformModel): SelectOption => ({ value: model.name })))
                        .selected(this.data.platformModels.findIndex((model: QaPlatformModel) => model.id === this.data.platformModelId))
                        .value(this.data.platformModels.find((model: QaPlatformModel) => model.id === this.data.platformModelId)?.name || '选择模型')
                        .controlSize(ControlSize.SMALL).font({ size: 12, family: workspaceSansFamily(this.workspaceBreakpoint) }).layoutWeight(1)
                        .fontColor($r('app.color.body')).backgroundColor($r('app.color.canvas'))
                        .menuBackgroundColor($r('app.color.canvas')).optionBgColor($r('app.color.canvas'))
                        .optionFont({ size: 14, family: workspaceSansFamily(this.workspaceBreakpoint) }).optionFontColor($r('app.color.ink'))
                        .selectedOptionBgColor($r('app.color.surface_card')).selectedOptionFontColor($r('app.color.ink'))
                        .height(36).padding({ left: 8, right: 8 }).borderRadius(8)
                        .border({ width: 1, color: $r('app.color.hairline') })
                        .enabled(!this.data.platformLoading && !this.data.sending && this.data.platformModels.length > 0)
                        .onSelect((index: number) => { this.data.platformModelId = this.data.platformModels[index]?.id || ''; })
                        .id('qa_platform_model')
                      if (this.data.platformRemaining >= 0) {
                        Text('本月可用额度：' + formatPlatformCredit(this.data.platformRemaining))
                          .fontSize(12).fontColor($r('app.color.muted')).maxLines(1).id('qa_platform_quota')
                      }
                      ToolbarAction({ label: '刷新', showIcon: false, controlHeight: 32, available: !this.data.platformLoading,
                        onAction: () => { void this.data.loadPlatformModels(); } })
                    }.width('100%')
                    if (this.data.platformIssue()) Text(this.data.platformIssue()).fontSize(12)
                      .fontColor(this.data.platformError ? $r('app.color.error') : $r('app.color.muted')).width('100%')
                  }
                  if (this.canAsk() || this.data.sending) {
                    TextArea({ text: this.data.question, controller: this.questionController,
                      placeholder: '询问学习日志中的内容' })
                      .width('100%').constraintSize({ minHeight: 42, maxHeight: 126 }).fontSize(14)
                      .padding({ left: 2, right: 2, top: 10, bottom: 10 })
                      .enterKeyType(EnterKeyType.NEW_LINE)
                      .key('qa_question_input').id('qa_question_input')
                      .monopolizeEvents(true)
                      .backgroundColor(Color.Transparent).border({ width: 0 }).borderRadius(0)
                      .enabled(!this.data.switchingSession && !this.data.sending && !this.data.questionEdit())
                      .onFocus(() => this.focusQuestion())
                      .onBlur(() => this.blurQuestion())
                      .onTextSelectionChange((start: number, end: number) => {
                        this.questionSelectionStart = start;
                        this.questionSelectionEnd = end;
                      })
                      .onChange((value: string, preview?: PreviewText) => {
                        if (this.data.switchingSession) return;
                        this.composingQuestion = !!preview?.value;
                        this.data.question = value;
                        this.onDraftChange(!!value.trim());
                        if (value.trim()) this.setComposerHidden(false);
                      })
                      .onKeyPreIme((event: KeyEvent) => {
                        if (this.data.switchingSession || this.composingQuestion) return false;
                        if (workspaceKey(event, KeyCode.KEYCODE_ENTER, false, true)) {
                          const start = this.questionSelectionStart;
                          this.data.question = this.data.question.slice(0, start) + '\n' + this.data.question.slice(this.questionSelectionEnd);
                          this.scheduleQuestionCaret(start + 1);
                          return true;
                        }
                        if (workspaceKey(event, KeyCode.KEYCODE_ENTER)) { if (this.canAsk()) this.sendQuestion(); return true; }
                        return false;
                      })
                      .onKeyEvent((event: KeyEvent) => textNavigationKey(event))

                    Row({ space: 8 }) {
                      Row({ space: 0 }) {
                        Button('仅依据日志', { type: ButtonType.Normal }).height(34).fontSize(12).fontWeight(FontWeight.Bold)
                          .padding({ left: 9, right: 9 }).borderRadius(4)
                          .clip(true)
                          .fontColor(this.data.answerMode === 'logs_only' ? $r('app.color.ink') : $r('app.color.muted'))
                          .backgroundColor(this.data.answerMode === 'logs_only' ? $r('app.color.canvas') : Color.Transparent)
                          .onClick(() => this.data.answerMode = 'logs_only')
                        Button('日志 + 通用知识', { type: ButtonType.Normal }).height(34).fontSize(12).fontWeight(FontWeight.Bold)
                          .padding({ left: 9, right: 9 }).borderRadius(4)
                          .clip(true)
                          .fontColor(this.data.answerMode === 'logs_and_general' ? $r('app.color.ink') : $r('app.color.muted'))
                          .backgroundColor(this.data.answerMode === 'logs_and_general' ? $r('app.color.canvas') : Color.Transparent)
                          .onClick(() => this.data.answerMode = 'logs_and_general')
                      }.enabled(!this.data.switchingSession).height(42).padding(3).backgroundColor($r('app.color.surface_soft'))
                      .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6).clip(true)
                      Blank()
                      Button({ type: ButtonType.Normal }) {
                        if (this.data.sending) Rect().width(13).height(13).fill(Color.White).radius(2)
                        else Image($r('app.media.send')).width(17).height(17).objectFit(ImageFit.Contain)
                      }
                      .width(42).height(42).padding(0).borderRadius(6).clip(true)
                      .id('qa_send')
                      .backgroundColor(this.data.sending ? $r('app.color.surface_dark') : $r('app.color.primary'))
                      .fontColor(Color.White)
                      .opacity(this.data.switchingSession || this.data.sending && (this.data.receivedDone || !!this.data.pendingWrite) ||
                        !this.data.sending && (this.data.sessionLoading || this.data.question.trim().length === 0) ? 0.58 : 1)
                      .enabled(!this.data.switchingSession && (this.data.sending ? !this.data.receivedDone && !this.data.pendingWrite :
                        this.canAsk() && !this.data.questionEdit() && !this.data.sessionLoading && !this.data.taskSaving && !this.data.taskBlocked && !this.data.taskSaveError && this.data.question.trim().length > 0))
                      .accessibilityText(this.data.sending ? (this.data.receivedDone || !!this.data.pendingWrite ?
                        '正在保存回答' : '停止生成') : '发送问题')
                      .bindTips(this.data.sending ? (this.data.receivedDone || !!this.data.pendingWrite ?
                        '正在保存回答' : '停止生成') : '发送问题', WORKSPACE_TIPS)
                      .onClick(() => this.data.sending ? this.data.stop() : this.sendQuestion())
                    }
                    .width('100%')
                    .alignItems(VerticalAlign.Center)
                  }
                }
                .width('100%')
                .padding(10)
                .backgroundColor($r('app.color.canvas'))
                .border({ width: 0.5, color: $r('app.color.hairline_soft') })
                .borderRadius(12)
                .shadow({
                  radius: this.getUIContext().vp2px(32),
                  color: $r('app.color.popover_shadow'),
                  offsetY: this.getUIContext().vp2px(12)
                })
              }
            }
            .width('100%')
            .padding({ left: this.composerHorizontalInset(), right: this.composerHorizontalInset(), bottom: 10 })
            .opacity(this.hideComposer() ? 0 : 1)
            .onAreaChange((_old, area) => this.composerHeight = Number(area.height))
            .translate({ y: this.hideComposer() ? this.composerHeight : 0 })
            .hitTestBehavior(this.hideComposer() ? HitTestMode.None : HitTestMode.Default)
            .animation({ duration: 140, curve: Curve.Ease })
            this.qaScrollToBottomButton()
            if (!this.isLargeWorkspace()) this.qaBackToTopButton()
          }
          .layoutWeight(1)
          .width('100%')
        }
        .width('100%')
        .height('100%').backgroundColor($r('app.color.canvas'))
      }
      .height('100%').width('100%').justifyContent(FlexAlign.Center)
        if (this.isLargeWorkspace()) this.qaBackToTopButton()
      }.layoutWeight(1).width('100%')
        .onAreaChange((_old, area) => this.contentViewportWidth = Number(area.width))
    }
    .width('100%').height('100%')
    .backgroundColor($r('app.color.canvas'))
  }
}
