import {
  BackToTopControl, FrameAction, READING_MAX_WIDTH, WorkspaceBreakpoint, appFeedback, usesWideTypography
} from '@study-log/arkui';
import { webview } from '@kit.ArkWeb';
import common from '@ohos.app.ability.common';
import { apiClient } from '../network/ApiClient';
import { activeInstance } from '../network/InstanceConfig';

class ReaderFrameBridge {
  previewImage(source: string): void {
    if (/^(data:image\/|https:\/\/)/.test(source)) AppStorage.setOrCreate('previewImageSource', source);
  }
  onRendered: (sequence: number) => void = () => {};
  onViewportReady: (sequence: number) => void = () => {};
  onFailed: (sequence: number) => void = () => {};
  onActiveHeading: (headingId: string) => void = () => {};
  onReadingPosition: (sequence: number, position: string) => void = () => {};
  readingPosition(sequence: number, position: string): void { this.onReadingPosition(sequence, position); }
  onSearchInset: (heightPx: number) => void = () => {};
  searchInset(heightPx: number): void { this.onSearchInset(heightPx); }
  onSplitScroll: (key: string, progress: number) => void = () => {};
  splitScroll(key: string, progress: number): void { this.onSplitScroll(key, progress); }
  onQaLayoutChange: (key: string, active: boolean, offset: number) => void = () => {};
  qaLayoutChange(key: string, active: boolean, offset: number): void { this.onQaLayoutChange(key, active, offset); }
  onQaGeometryChange: (key: string, sequence: number) => void = () => {};
  qaGeometryChange(key: string, sequence: number): void { this.onQaGeometryChange(key, sequence); }
  onQaFollowStopped: (key: string) => void = () => {};
  qaFollowStopped(key: string): void { this.onQaFollowStopped(key); }

  onQaQuestionEdit: (key: string, id: string, token: string, action: string, value: string) => void = () => {};

  qaQuestionEdit(key: string, id: string, token: string, action: string, value: string): void { this.onQaQuestionEdit(key, id, token, action, value); }

  onBottomInsetReady: (revision: number, offset: number) => void = () => {};

  bottomInsetReady(revision: number, offset: number): void { this.onBottomInsetReady(revision, offset); }

  activeHeading(headingId: string): void {
    this.onActiveHeading(headingId);
  }

  failed(sequence: number): void {
    this.onFailed(sequence);
  }

  viewportReady(sequence: number): void {
    this.onViewportReady(sequence);
  }

  rendered(sequence: number): void {
    this.onRendered(sequence);
  }

}

@Component
export struct MarkdownReader {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @Prop @Watch('contentChanged') content: string = '';
  @Prop @Watch('contentChanged') qaHistory: string = '';
  onQaHistoryLoad: (questionId: string) => void = () => {};
  @Prop @Watch('viewportRequested') viewportRequestRevision: number = 0;
  @Prop contentMode: string = 'document';
  onImageDrop?: (event: DragEvent) => void;
  @Prop fillAvailableWidth: boolean = false;
  @Prop @Watch('viewportRequested') stableViewport: boolean = false;
  @State private surfaceWidth: number = 0;
  @State private surfaceInset: number = 0;
  @Prop @Watch('contentTopInsetChanged') contentTopInset: number = 0;
  @Prop @Watch('contentBottomInsetChanged') contentBottomInset: number = 0;
  @Prop followEnd: boolean = false;
  @Prop presentationFollowEnd: boolean = false;
  @Prop @Watch('contentChanged') scrollToEndRequestRevision: number = 0;
  @Prop smoothScrollToEnd: boolean = false;
  @Prop resetScrollOnContentChange: boolean = false;
  @Prop @Watch('contentChanged') documentKey: string = '';
  @Prop restoreScrollOffset: number = 0;
  @Prop @Watch('themePreferenceChanged') themePreference: string = 'system';
  @StorageProp('systemTheme') @Watch('systemThemeChanged') private systemTheme: string = 'light';
  @StorageProp('pref_readingScale') @Watch('readingScaleChanged') private readingScale: number = 1;
  @Prop targetHeading: string = '';
  @Prop targetHeadingIndex: number = -1;
  @Prop targetHeadingId: string = '';
  @Prop targetKind: string = '';
  @Prop documentVersion: string = '';
  @Prop returnPosition: string = '';
  onReadingPosition: (position: string) => void = () => {};
  @Prop targetQuery: string = '';
  @Prop targetHeadingsOnly: boolean = false;
  @Prop targetIgnoreCase: boolean = true;
  @Prop searchSectionIndex: number = -2;
  @Prop searchSectionTitle: string = '';
  @Prop searchHitLine: number = 0;
  @Prop searchSourceOnly: boolean = false;
  @Prop searchDateLine: string = '';
  @Prop searchChanged: boolean = false;
  @Prop searchExcerpt: string = '';
  @Prop @Watch('targetRequestChanged') targetRevision: number = 0;
  @Prop @Watch('outlineRequestChanged') outlineRequestRevision: number = 0;
  @Prop @Watch('scrollToTopRequestChanged') scrollToTopRequestRevision: number = 0;
  @Prop showBackToTop: boolean = true;
  @Prop backToTopInset: number = 14;
  @Prop trackScrollProgress: boolean = false;
  @Prop trackActiveHeading: boolean = false;
  @Prop @Watch('splitScrollChanged') splitScrollEnabled: boolean = false;
  @Prop @Watch('splitScrollChanged') splitScrollKey: string = '';
  @Prop @Watch('splitScrollRequested') splitScrollRequest: string = '';
  onSplitScroll: (key: string, progress: number) => void = () => {};
  private splitScrollConfigured: boolean = false;
  onInternalLink: (date: string, heading: string) => void = () => {};
  onCitationLink: (date: string, heading: string, headingIndex: number) => void = () => {};
  onWikiCitationLink: (pageId: string, title: string) => void = () => {};
  onWikiReviewLink: (reviewId: string) => void = () => {};
  onQaFollowStopped: () => void = () => {};
  onQaAnswerAction: (id: string, action: string, target: string) => void = () => {};
  onQaQuestionEdit: (id: string, token: string, action: string, value: string) => void = () => {};
  onQaAttemptAction: (id: string, action: string) => void = () => {};
  onWikiSourceLink: (kind: string, date: string, heading: string, noteId: string) => void = () => {};
  onTargetResult: (kind: string, found: boolean) => void = () => {};
  onRenderReady: () => void = () => {};
  onRenderFailed: (documentKey: string) => void = () => {};
  onViewportReady: () => void = () => {};
  onContentRendered: (content: string, documentKey: string) => void = () => {};
  onScrollPosition: (yOffset: number, layoutChange: boolean) => void = () => {};
  onScrollProgress: (progress: number) => void = () => {};
  onScrollRemaining: (remaining: number) => void = () => {};
  onTopDividerPosition: (yOffset: number) => void = () => {};
  onSearchInset: (height: number) => void = () => {};
  onActiveHeading: (headingId: string) => void = () => {};
  onWorkspaceKey: (event: KeyEvent) => boolean = () => false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private frameBridge: ReaderFrameBridge = new ReaderFrameBridge();
  @State private ready: boolean = false;
  @State private webContentReady: boolean = false;
  @State private scrollOffset: number = 0;
  @State private scrollProgress: number = 0;
  private handledTargetRevision: number = -1;
  private handledEndRevision: number = 0;
  private lastRenderKey: string = '';
  private completedContentKey: string = '';
  private renderSequence: number = 0;
  private lastRenderedContent: string = '';
  private lastRenderedDocumentKey: string = '';
  private renderScheduled: boolean = false;
  private renderTimer: number = -1;
  private active: boolean = false;
  private viewportSequence: number = 0;
  private maxScrollOffset: number = 0;
  private scrollRangeQueryPending: boolean = false;
  private scrollRangeQueryQueued: boolean = false;
  private scrollRangeRevision: number = 0;
  private scrollPositionRevision: number = 0;
  private activeHeadingQueryPending: boolean = false;
  private viewportWidthPx: number = 0;
  private bottomInsetRevision: number = 0;
  private bottomInsetChanging: boolean = false;
  private qaLayoutChanging: boolean = false;
  private qaLayoutRevision: number = 0;

  private contentBottomInsetChanged(): void {
    if (!this.active || !this.ready) return;
    this.bottomInsetChanging = true;
    const revision = ++this.bottomInsetRevision;
    this.controller.runJavaScript(`window.setReaderBottomInset(${Math.max(0, this.contentBottomInset)}, ${revision})`);
  }

  private qaLayoutChanged(key: string, changing: boolean, offset: number): void {
    if (!this.active || !this.ready || this.contentMode !== 'qa' || key !== this.documentKey || !Number.isFinite(offset)) return;
    const revision = ++this.qaLayoutRevision;
    this.qaLayoutChanging = true;
    if (changing) return;
    this.onScrollPosition(offset, true);
    const sequence = this.renderSequence;
    this.getUIContext().postFrameCallback(new FrameAction(() => {
      if (revision !== this.qaLayoutRevision) return;
      this.qaLayoutChanging = false;
      if (this.isCurrentRender(sequence) && key === this.documentKey && this.contentMode === 'qa') this.measureScrollRange();
    }));
  }

  private viewportRequested(): void {
    this.viewportSequence++;
    this.getUIContext().postFrameCallback(new FrameAction(() => this.checkViewport()));
  }

  private checkViewport(): void {
    if (this.active && this.ready && this.viewportWidthPx > 0) {
      const sequence = ++this.viewportSequence;
      this.controller.runJavaScript(`window.waitForReaderViewport(${this.viewportWidthPx}, ${this.stableViewport}, ${sequence})`);
    }
  }

  aboutToAppear(): void {
    this.active = true;
    this.frameBridge.onQaLayoutChange = (key: string, changing: boolean, offset: number) => this.qaLayoutChanged(key, changing, offset);
    this.frameBridge.onQaGeometryChange = (key: string, sequence: number) => {
      if (!this.qaLayoutChanging && this.contentMode === 'qa' && key === this.documentKey && this.isCurrentRender(sequence)) {
        this.measureScrollRange();
      }
    };
    this.frameBridge.onQaFollowStopped = (key: string) => {
      if (this.active && this.ready && this.contentMode === 'qa' && key === this.documentKey) this.onQaFollowStopped();
    };
    this.frameBridge.onQaQuestionEdit = (key: string, id: string, token: string, action: string, value: string) => {
      if (this.active && this.ready && this.contentMode === 'qa' && key === this.documentKey &&
        typeof id === 'string' && id.length > 0 && id.length <= 120 && ['change', 'send', 'cancel', 'copy', 'review'].includes(action) &&
        typeof token === 'string' && token.length > 0 && token.length <= 120 &&
        typeof value === 'string' && value.length <= 2000) this.onQaQuestionEdit(id, token, action, value);
    };
    this.frameBridge.onBottomInsetReady = (revision: number, offset: number) => {
      if (!this.active || !this.ready || revision !== this.bottomInsetRevision) return;
      this.onScrollPosition(offset, true);
      this.bottomInsetChanging = false;
      this.measureScrollRange();
    };
    this.frameBridge.onActiveHeading = (headingId: string) => {
      if (this.active && this.ready && this.trackActiveHeading) this.onActiveHeading(headingId);
    };
    this.frameBridge.onFailed = (sequence: number) => {
      if (this.acceptsRender(sequence)) this.onRenderFailed(this.lastRenderedDocumentKey);
    };
    this.frameBridge.onViewportReady = (sequence: number) => {
      if (this.active && this.ready && sequence === this.viewportSequence) this.onViewportReady();
    };
    this.frameBridge.onSplitScroll = (key: string, progress: number) => {
      if (this.active && this.webContentReady && this.completedContentKey === this.desiredContentKey() &&
        this.splitScrollEnabled && key === this.splitScrollKey && Number.isFinite(progress)) this.onSplitScroll(key, progress);
    };
    this.frameBridge.onReadingPosition = (sequence: number, position: string) => {
      if (this.contentMode === 'log' && this.acceptsRender(sequence)) this.onReadingPosition(position);
    };
    this.frameBridge.onSearchInset = (heightPx: number) => {
      if (!this.active || this.contentMode !== 'log' || !Number.isFinite(heightPx) || heightPx < 0) return;
      this.onSearchInset(this.getUIContext().px2vp(heightPx));
    };
    this.frameBridge.onRendered = (sequence: number) => {
      if (!this.acceptsRender(sequence)) return;
      const endRevision = this.scrollToEndRequestRevision;
      if (endRevision > 0 && endRevision !== this.handledEndRevision) {
        this.controller.runJavaScript('window.scrollY', (error, result: string) => {
          if (!this.acceptsRender(sequence)) return;
          const offset = Number.parseFloat(result);
          if (!error && !Number.isNaN(offset)) this.onScrollPosition(offset, true);
          this.handledEndRevision = endRevision;
        });
      } else this.handledEndRevision = endRevision;
      this.completedContentKey = this.desiredContentKey();
      this.webContentReady = true;
      this.splitScrollChanged();
      this.measureScrollRange();
      this.measureActiveHeading();
      this.measureTopDividerPosition();
      this.onRenderReady();
      this.onContentRendered(this.lastRenderedContent, this.lastRenderedDocumentKey);
    };
  }

  aboutToDisappear(): void {
    if (this.ready && this.splitScrollConfigured) this.controller.runJavaScript('window.configureReaderSplitScroll("", false)');
    if (this.ready && this.contentMode === 'qa') this.controller.runJavaScript('window.cancelQaPresentation?.()');
    this.active = false;
    this.qaLayoutChanging = false;
    this.qaLayoutRevision++;
    this.renderSequence++;
    this.viewportSequence++;
    if (this.renderTimer >= 0) clearTimeout(this.renderTimer);
    this.renderTimer = -1;
    this.renderScheduled = false;
  }

  aboutToReuse(): void {
    this.requestRender();
  }

  private contentChanged(): void {
    this.splitScrollChanged();
    if (this.documentKey !== this.lastRenderedDocumentKey) {
      this.qaLayoutChanging = false;
      this.qaLayoutRevision++;
    }
    this.requestRender();
  }

  private splitScrollChanged(): void {
    if (!this.active || !this.ready) return;
    if (!this.splitScrollEnabled && !this.splitScrollConfigured) return;
    this.splitScrollConfigured = this.splitScrollEnabled && this.webContentReady &&
      this.completedContentKey === this.desiredContentKey();
    this.controller.runJavaScript(`window.configureReaderSplitScroll(${JSON.stringify(this.splitScrollKey)}, ${this.splitScrollConfigured})`);
  }

  private splitScrollRequested(): void {
    if (!this.active || !this.ready || !this.webContentReady || !this.splitScrollEnabled || !this.splitScrollRequest) return;
    this.controller.runJavaScript(`window.applyReaderSplitScroll(JSON.parse(${JSON.stringify(this.splitScrollRequest)}))`);
  }

  onDidBuild(): void {
    if (this.ready) this.requestRender();
  }

  private themePreferenceChanged(): void {
    this.requestRender();
  }

  private systemThemeChanged(): void {
    if (this.themePreference === 'system') this.requestRender();
  }

  private contentTopInsetChanged(): void {
    this.requestRender();
  }

  private readingScaleChanged(): void {
    if (!this.ready) return;
    this.controller.runJavaScript(`document.documentElement.style.setProperty('--reading-scale', '${this.readingScale}');`);
    this.measureScrollRange();
  }

  private targetRequestChanged(): void {
    this.requestRender();
  }

  private outlineRequestChanged(): void {
    if (!this.ready || this.outlineRequestRevision <= 0) return;
    this.measureActiveHeading();
  }

  private javaScriptString(result: string): string {
    if (result.length < 2 || !result.startsWith('"') || !result.endsWith('"')) return result;
    try {
      return JSON.parse(result) as string;
    } catch (_) {
      return result;
    }
  }

  private scrollToTopRequestChanged(): void {
    if (!this.ready || this.scrollToTopRequestRevision <= 0) return;
    this.scrollToTop();
  }

  private requestRender(): void {
    if (!this.active || this.renderScheduled) return;
    this.renderScheduled = true;
    this.renderTimer = setTimeout(() => {
      this.renderTimer = -1;
      this.renderScheduled = false;
      this.render();
    }, 0);
  }

  private desiredRenderKey(): string {
    // targetRevision identifies the command. Its kind and query may be cleared before the frame arrives.
    const theme = this.themePreference === 'dark' || this.themePreference === 'light' ?
      this.themePreference : this.systemTheme;
    return JSON.stringify([
      this.content, this.qaHistory, this.contentMode, Math.max(0, this.contentTopInset),
      JSON.stringify(apiClient.getToken()), activeInstance.origin, theme,
      usesWideTypography(this.workspaceBreakpoint) ? 'wide' : 'compact',
      this.targetHeading, this.targetHeadingIndex, this.targetHeadingId,
      this.searchSectionIndex, this.searchSectionTitle, this.searchHitLine, this.searchSourceOnly, this.searchDateLine,
      this.searchChanged, this.searchExcerpt,
      this.targetHeadingsOnly, this.targetIgnoreCase, this.targetRevision, this.followEnd, this.resetScrollOnContentChange,
      this.documentKey, Math.max(0, this.restoreScrollOffset), this.scrollToEndRequestRevision, this.presentationFollowEnd
    ]);
  }

  private desiredContentKey(): string {
    return JSON.stringify([this.content, this.documentKey, this.contentMode, this.contentTopInset,
      apiClient.getToken(), activeInstance.origin, this.themePreference, this.systemTheme, this.readingScale,
      usesWideTypography(this.workspaceBreakpoint)]);
  }

  private isCurrentRender(sequence: number): boolean {
    return this.active && this.ready && sequence === this.renderSequence;
  }

  private acceptsRender(sequence: number): boolean {
    return this.isCurrentRender(sequence) && this.lastRenderKey === this.desiredRenderKey();
  }

  private render(): void {
    if (!this.active || !this.ready) return;
    const renderedContent = this.content;
    const markdown = JSON.stringify(renderedContent);
    const contentMode = JSON.stringify(this.contentMode);
    const contentTopInset = Math.max(0, this.contentTopInset);
    const token = JSON.stringify(apiClient.getToken());
    const origin = JSON.stringify(activeInstance.origin);
    const theme = this.themePreference === 'dark' || this.themePreference === 'light' ?
      this.themePreference : this.systemTheme;
    const typography = usesWideTypography(this.workspaceBreakpoint) ? 'wide' : 'compact';
    const heading = JSON.stringify(this.targetHeading);
    const headingId = JSON.stringify(this.targetHeadingId);
    const query = JSON.stringify(this.targetQuery);
    const shouldApplyTarget = this.targetRevision > 0 && this.handledTargetRevision !== this.targetRevision;
    const hasNewContent = renderedContent !== this.lastRenderedContent;
    const documentChanged = this.documentKey.length > 0 && this.documentKey !== this.lastRenderedDocumentKey;
    const restoreScrollOffset = Math.max(0, this.restoreScrollOffset);
    const revision = this.targetRevision;
    const kind = this.targetKind;
    if (shouldApplyTarget) this.handledTargetRevision = revision;
    // Body lines start at 1. The date is outside the preview (-1), and older servers send no line (0).
    const searchTarget = this.searchHitLine ?
      `, { line: ${this.searchHitLine}, section: ${this.searchSectionIndex}, title: ${JSON.stringify(this.searchSectionTitle)}, ` +
      `sourceOnly: ${this.searchSourceOnly}, dateLine: ${JSON.stringify(this.searchDateLine)}, ` +
      `changed: ${this.searchChanged}, excerpt: ${JSON.stringify(this.searchExcerpt)} }` : '';
    const afterRender = shouldApplyTarget ?
      (kind === 'return' ? `window.restoreReadingPosition(${JSON.stringify(this.returnPosition)})` :
        kind === 'citation' ? `window.readerSearch.citation(renderedOutlineContent, ${query}, ${heading})` :
        kind === 'search' ? `window.scrollToText(${query}, ${this.targetIgnoreCase}, ${this.targetHeadingsOnly}${searchTarget})` :
        (this.targetHeading || this.targetHeadingId ?
          `window.${kind === 'internal' ? 'scrollToInternalHeading' : 'scrollToHeading'}(${heading}, ${this.targetHeadingIndex}, ${headingId})` : 'window.scrollToTop()')) :
      (this.contentMode === 'qa' && this.scrollToEndRequestRevision > 0 && this.scrollToEndRequestRevision !== this.handledEndRevision ? `window.resumeQaFollow(${this.smoothScrollToEnd})` :
      this.followEnd || this.scrollToEndRequestRevision > 0 && this.scrollToEndRequestRevision !== this.handledEndRevision ? 'window.scrollTo(0, document.body.scrollHeight)' :
        (documentChanged ? this.contentMode === 'qa' ? 'window.resumeQaFollow(false)' : `window.scrollTo(0, ${restoreScrollOffset})` :
          (this.resetScrollOnContentChange && hasNewContent ? 'window.scrollToTop()' : 'true')));
    const targetResultUrl = JSON.stringify(
      `study-log://target-result?kind=${encodeURIComponent(kind)}&revision=${revision}`
    );
    const afterRenderAction = shouldApplyTarget && kind ?
      `const found = Boolean(${afterRender}); ${kind === 'internal' || kind === 'shared' || kind === 'shared-return' ? 'if (!found) window.scrollToTop(); ' : ''}window.location.href = ${targetResultUrl} + '&found=' + (found ? '1' : '0')` :
      afterRender;
    const renderKey = this.desiredRenderKey();
    if (renderKey === this.lastRenderKey) return;
    this.lastRenderKey = renderKey;
    this.lastRenderedContent = renderedContent;
    this.lastRenderedDocumentKey = this.documentKey;
    const renderSequence = ++this.renderSequence;
    const reuseContent = this.contentMode === 'log' && this.completedContentKey === this.desiredContentKey();
    if (!reuseContent) this.completedContentKey = '';
    const renderContent = reuseContent ? 'Promise.resolve()' :
      `window.renderMarkdown(${markdown}, ${token}, '${theme}', ${contentMode}, ${origin}, ` +
      `${JSON.stringify(this.documentKey)}, ${this.presentationFollowEnd})`;
    this.controller.runJavaScript(
      (documentChanged ? 'window.clearLocatedHeading(); window.readerSearch?.clear(); ' : '') +
      `document.documentElement.style.setProperty('--content-top-inset', '${contentTopInset}px'); ` +
      `document.documentElement.style.setProperty('--reading-scale', '${this.readingScale}'); ` +
      `document.documentElement.dataset.typography = '${typography}'; ` +
      `window.readerActionRevision = ${renderSequence}; ` +
      `window.readerDocumentKey = ${JSON.stringify(this.documentKey)}; window.readerVersion = ${JSON.stringify(this.documentVersion)}; ` +
      (this.contentMode === 'qa' ? `window.setQaHistory(${JSON.stringify(this.qaHistory)}); ` : 'window.setQaHistory(""); ') +
      `${renderContent}.then(() => { if (window.readerActionRevision !== ${renderSequence}) return; ${afterRenderAction}; ${this.contentMode === 'qa' ? 'window.qaHistoryReady();' : ''} ` +
      `requestAnimationFrame(() => requestAnimationFrame(() => { window.readerFrames.rendered(${renderSequence}); })); })` +
      `.catch(() => window.readerFrames.failed(${renderSequence}))`,
      (error) => {
        if (error && this.acceptsRender(renderSequence)) {
          this.onRenderFailed(this.lastRenderedDocumentKey);
          this.lastRenderKey = '';
          this.lastRenderedContent = '';
          this.lastRenderedDocumentKey = '';
        }
      }
    );
  }

  private handleTargetResult(url: string): boolean {
    if (!url.startsWith('study-log://target-result?')) return false;
    const values = this.queryValues(url);
    if (`${this.handledTargetRevision}` === values['revision'] && values['kind']) {
      this.onTargetResult(values['kind'], values['found'] === '1');
    }
    return true;
  }

  private handleInternalLink(url: string): boolean {
    if (!url.startsWith('study-log://wikilink?')) return false;
    const values = this.queryValues(url);
    this.onInternalLink((values['date'] || '').trim(), (values['heading'] || '').trim());
    return true;
  }

  private handleCitationLink(url: string): boolean {
    if (!url.startsWith('study-log://citation?')) return false;
    const values = this.queryValues(url);
    const headingIndex = Number.parseInt(values['headingIndex'] || '-1');
    this.onCitationLink(values['date'] || '', values['heading'] || '', Number.isNaN(headingIndex) ? -1 : headingIndex);
    return true;
  }

  private measureTopDividerPosition(): void {
    if (this.contentMode !== 'qa') return;
    this.controller.runJavaScript(
      "(() => { const item = document.querySelector('.qa-message'); " +
        "return item ? item.offsetTop + item.offsetHeight : 0; })()",
      (error, result: string) => {
        if (error) return;
        const position = Number.parseFloat(result);
        this.onTopDividerPosition(Number.isFinite(position) ? Math.max(0, position) : 0);
      }
    );
  }

  private queryValues(url: string): Record<string, string> {
    const values: Record<string, string> = {};
    const queryIndex = url.indexOf('?');
    if (queryIndex < 0) return values;
    url.slice(queryIndex + 1).split('&').forEach((part: string) => {
      const separator = part.indexOf('=');
      if (separator < 0) return;
      values[decodeURIComponent(part.slice(0, separator).replace(/\+/g, ' '))] =
        decodeURIComponent(part.slice(separator + 1).replace(/\+/g, ' '));
    });
    return values;
  }

  private handleWikiCitationLink(url: string): boolean {
    if (!url.startsWith('study-log://wiki-citation?')) return false;
    const values = this.queryValues(url);
    this.onWikiCitationLink(values['pageId'] || '', values['title'] || '');
    return true;
  }

  private handleWikiSourceLink(url: string): boolean {
    if (!url.startsWith('study-log://wiki-source?')) return false;
    const values = this.queryValues(url);
    this.onWikiSourceLink(values['kind'] || '', values['date'] || '', values['heading'] || '', values['noteId'] || '');
    return true;
  }

  private confirmExternalLink(url: string): void {
    AlertDialog.show({
      message: `即将使用系统浏览器打开：\n${url}`,
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: { value: '打开', action: () => this.openExternalLink(url) }
    });
  }

  private async openExternalLink(url: string): Promise<void> {
    const host = this.getUIContext().getHostContext() as common.UIAbilityContext;
    try {
      await host.startAbility({ action: 'ohos.want.action.viewData', uri: url });
    } catch (_) {
      appFeedback.show('无法打开系统浏览器', 'error');
    }
  }

  private handleNavigation(url: string): boolean {
    if (this.handleTargetResult(url)) return true;
    if (url.startsWith('study-log://qa-history?')) {
      const values = this.queryValues(url);
      if (this.contentMode === 'qa' && values['key'] === this.documentKey) this.onQaHistoryLoad(values['target'] || '');
      return true;
    }
    if (url.startsWith('study-log://qa-answer?')) {
      const values = this.queryValues(url);
      if (this.contentMode === 'qa' && values['id'] && ['source', 'copy', 'edit', 'version', 'regenerate', 'save', 'retry', 'discard'].includes(values['action'])) {
        this.onQaAnswerAction(values['id'], values['action'], values['target'] || '');
      }
      return true;
    }
    if (url.startsWith('study-log://qa-attempt?')) {
      const values = this.queryValues(url);
      if (this.contentMode === 'qa' && values['id'] && (values['action'] === 'retry' || values['action'] === 'edit')) {
        this.onQaAttemptAction(values['id'], values['action']);
      }
      return true;
    }
    if (url.startsWith('study-log://wiki-review?')) {
      this.onWikiReviewLink(this.queryValues(url)['id'] || '');
      return true;
    }
    if (this.handleWikiCitationLink(url)) return true;
    if (this.handleWikiSourceLink(url)) return true;
    if (this.handleCitationLink(url)) return true;
    if (this.handleInternalLink(url)) return true;
    if (!/^https?:\/\//i.test(url)) return false;
    this.confirmExternalLink(url);
    return true;
  }

  private handleScroll(yOffset: number): void {
    this.scrollPositionRevision++;
    this.scrollOffset = Math.max(0, yOffset);
    this.onScrollPosition(yOffset, this.bottomInsetChanging || this.qaLayoutChanging ||
      this.scrollToEndRequestRevision > 0 && this.scrollToEndRequestRevision !== this.handledEndRevision);
    this.measureActiveHeading();
    if (!this.showBackToTop && !this.trackScrollProgress) return;
    this.updateScrollProgress();
    if (this.maxScrollOffset <= 0 || this.scrollOffset > this.maxScrollOffset) this.measureScrollRange();
  }

  private measureActiveHeading(): void {
    if (!this.trackActiveHeading || !this.ready || this.activeHeadingQueryPending) return;
    this.activeHeadingQueryPending = true;
    const sequence = this.renderSequence;
    this.controller.runJavaScript('window.currentHeadingId()', (error, result: string) => {
      this.activeHeadingQueryPending = false;
      if (!error && this.acceptsRender(sequence)) this.onActiveHeading(this.javaScriptString(result));
    });
  }

  private updateScrollProgress(): void {
    this.scrollProgress = this.maxScrollOffset > 0 ?
      Math.min(1, Math.max(0, this.scrollOffset / this.maxScrollOffset)) : 0;
    this.onScrollProgress(this.scrollProgress);
    this.onScrollRemaining(Math.max(0, this.maxScrollOffset - this.scrollOffset));
  }

  private measureScrollRange(): void {
    if (!this.active || !this.ready || (!this.showBackToTop && !this.trackScrollProgress)) return;
    const revision = ++this.scrollRangeRevision;
    if (this.scrollRangeQueryPending) {
      this.scrollRangeQueryQueued = true;
      return;
    }
    this.scrollRangeQueryPending = true;
    this.scrollRangeQueryQueued = false;
    const sequence = this.renderSequence;
    const key = this.documentKey;
    const mode = this.contentMode;
    const positionRevision = this.scrollPositionRevision;
    this.controller.runJavaScript(
      `JSON.stringify([window.scrollY, Math.max(0, document.documentElement.scrollHeight - window.innerHeight)])`,
      (error, result: string) => {
        this.scrollRangeQueryPending = false;
        const queued = this.scrollRangeQueryQueued;
        this.scrollRangeQueryQueued = false;
        if (!error && this.isCurrentRender(sequence) && key === this.documentKey && mode === this.contentMode &&
          revision === this.scrollRangeRevision) {
          try {
            const range = JSON.parse(this.javaScriptString(result)) as number[];
            if (Array.isArray(range) && range.length === 2 && range.every((value: number) => Number.isFinite(value))) {
              this.maxScrollOffset = Math.max(0, range[1]);
              const offset = positionRevision === this.scrollPositionRevision ? range[0] : this.scrollOffset;
              this.scrollOffset = Math.min(this.maxScrollOffset, Math.max(0, offset));
              this.updateScrollProgress();
            }
          } catch (_) { /* Keep the last range if the WebView could not return a measurement. */ }
        }
        if (queued) this.measureScrollRange();
      }
    );
  }

  private scrollToTop(): void {
    this.controller.runJavaScript(
      `window.clearLocatedHeading(); window.scrollTo({ top: 0, behavior: ` +
      `(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) ? 'auto' : 'smooth' })`,
      () => {}
    );
  }

  build() {
    Stack({ alignContent: Alignment.BottomEnd }) {
      Row() {
      Web({
        src: $rawfile('markdown/index.html'),
        controller: this.controller,
        // Keep scrolling and overscroll on ArkWeb's independent render surface.
        renderMode: RenderMode.ASYNC_RENDER
      })
        .width(this.stableViewport && this.surfaceWidth > 0 ? this.surfaceWidth : '100%')
        .constraintSize({ maxWidth: this.stableViewport ? Math.max(this.surfaceWidth, READING_MAX_WIDTH) :
          (this.fillAvailableWidth ? '100%' : READING_MAX_WIDTH) })
        .height('100%')
        .offset({ x: this.stableViewport ? this.surfaceInset : 0 })
        .opacity(this.webContentReady ? 1 : 0)
        .backgroundColor($r('app.color.canvas'))
        .darkMode((this.themePreference === 'dark' ||
          (this.themePreference === 'system' && this.systemTheme === 'dark')) ? WebDarkMode.On : WebDarkMode.Off)
        .nestedScroll({ scrollForward: NestedScrollMode.SELF_FIRST, scrollBackward: NestedScrollMode.SELF_FIRST })
        .onDrop(this.onImageDrop)
        .javaScriptAccess(true)
        .javaScriptProxy({ object: this.frameBridge, name: 'readerFrames', methodList: ['rendered', 'viewportReady', 'previewImage', 'failed', 'activeHeading', 'searchInset', 'readingPosition', 'splitScroll', 'bottomInsetReady', 'qaQuestionEdit', 'qaLayoutChange', 'qaGeometryChange', 'qaFollowStopped'], controller: this.controller })
        .onAreaChange((_oldArea, area) => {
          if (this.stableViewport) return;
          this.viewportWidthPx = this.getUIContext().vp2px(Number(area.width));
          this.checkViewport();
        })
        .domStorageAccess(false)
        .onlineImageAccess(true)
        .horizontalScrollBarAccess(false)
        .verticalScrollBarAccess(false)
        .overScrollMode(this.contentMode === 'log' ? OverScrollMode.NEVER : OverScrollMode.ALWAYS)
        .onScroll((event: OnScrollEvent) => this.handleScroll(event.yOffset))
        .onKeyEvent((event: KeyEvent) => this.onWorkspaceKey(event))
        .onOverrideUrlLoading((request) => this.handleNavigation(request.getRequestUrl()))
        .onPageBegin(() => {
          this.completedContentKey = '';
          this.renderSequence++;
          this.viewportSequence++;
          this.ready = false;
          this.webContentReady = false;
        })
        .onPageEnd(() => {
          this.ready = true;
          if (this.contentBottomInset > 0) this.contentBottomInsetChanged();
          this.checkViewport();
          this.webContentReady = false;
          this.lastRenderKey = '';
          this.lastRenderedContent = '';
          this.lastRenderedDocumentKey = '';
          this.requestRender();
        })
      }.width('100%').height('100%').justifyContent(this.stableViewport ? FlexAlign.Start : FlexAlign.Center)
        .clip(this.stableViewport)
        .onAreaChange((_oldArea, area) => {
          if (!this.stableViewport) return;
          const width = this.fillAvailableWidth ? Number(area.width) : Math.min(Number(area.width), READING_MAX_WIDTH);
          this.surfaceInset = Math.max(0, (Number(area.width) - width) / 2);
          this.surfaceWidth = Math.max(this.surfaceWidth, width);
          this.viewportWidthPx = this.getUIContext().vp2px(width);
          this.checkViewport();
        })
      if (this.showBackToTop) {
        BackToTopControl({
          visible: this.scrollOffset > 8,
          progress: this.scrollProgress,
          scrollOffset: this.scrollOffset,
          onBackToTop: () => this.scrollToTop()
        })
          .margin({ right: this.backToTopInset, bottom: this.backToTopInset })
          .zIndex(3)
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.canvas'))
  }
}
