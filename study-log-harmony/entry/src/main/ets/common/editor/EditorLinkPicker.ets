import {
  ActionPanelHeader, InlineStatus, SearchField, WORKSPACE_TIPS, WorkspaceBreakpoint, iconTint,
  workspaceSerifFamily
} from '@study-log/arkui';
import { apiClient } from '../network/ApiClient';
import { ReadCancellation } from '../network/ReadCancellation';
import { EditorLinkCandidate, EditorLinksResponse, EditorLinkVerification, editorLinkMarkup,
  editorLinkSearchPath, editorLinkVerificationPath } from './EditorLinks';

@Component
export struct EditorLinkPicker {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @Prop initialAlias: string = '';
  onInsert: (markup: string) => Promise<void> = async () => {};
  onClose: () => void = () => {};
  @State private query: string = '';
  @State private alias: string = '';
  @State private aliasFocused: boolean = false;
  @State private results: EditorLinkCandidate[] = [];
  @State private loading: boolean = true;
  @State private loadingMore: boolean = false;
  @State private inserting: boolean = false;
  @State private notice: string = '';
  @State private expandedIndex: number = -1;
  private verification?: ReadCancellation;
  @State private error: string = '';
  @State private moreError: string = '';
  @State private hasMore: boolean = false;
  @State private headingsOnly: boolean = false;
  @State private caseSensitive: boolean = false;
  @State private date: string = '';
  @State private resultsKey: string = '';
  private nextOffset: number = 0;
  private read?: ReadCancellation;
  private moreRead?: ReadCancellation;
  private revision: number = 0;
  private timer: number = -1;
  private focusTimer: number = -1;
  private lifecycleRevision: number = 0;
  @State private narrow: boolean = false;
  @State private activeIndex: number = -1;
  private pointerActive: boolean = false;
  private scroller: Scroller = new Scroller();

  aboutToAppear(): void {
    this.inserting = false;
    this.query = this.initialAlias.slice(0, 500);
    this.alias = this.initialAlias;
    this.search(true);
    this.focusTimer = setTimeout(() => {
      this.focusTimer = -1;
      focusControl.requestFocus('editor_link_search');
    }, 60);
  }

  aboutToDisappear(): void {
    this.revision++;
    this.lifecycleRevision++;
    this.verification?.cancel();
    this.read?.cancel();
    this.moreRead?.cancel();
    if (this.timer >= 0) clearTimeout(this.timer);
    if (this.focusTimer >= 0) clearTimeout(this.focusTimer);
    this.focusTimer = -1;
  }

  private currentKey(): string {
    return `${this.query}\n${this.headingsOnly}\n${this.caseSensitive}\n${this.date}`;
  }

  private search(immediate: boolean = false): void {
    const revision = ++this.revision;
    if (this.timer >= 0) clearTimeout(this.timer);
    this.read?.cancel();
    this.moreRead?.cancel();
    this.moreRead = undefined;
    this.verification?.cancel();
    this.verification = undefined;
    this.inserting = false;
    this.expandedIndex = -1;
    this.notice = '';
    this.loading = true;
    this.loadingMore = false;
    this.error = '';
    this.moreError = '';
    this.hasMore = false;
    this.activeIndex = -1;
    const key = this.currentKey();
    const path = editorLinkSearchPath(this.query, {
      headingsOnly: this.headingsOnly, caseSensitive: this.caseSensitive, date: this.date, offset: 0
    });
    const read = new ReadCancellation();
    this.read = read;
    this.timer = setTimeout(async () => {
      try {
        const response = await apiClient.get<EditorLinksResponse>(path, read);
        if (revision !== this.revision || read.cancelled) return;
        if (!response || !Array.isArray(response.results)) throw new Error('链接目标响应格式异常');
        this.scroller.scrollTo({ xOffset: 0, yOffset: 0 });
        this.results = response.results;
        this.resultsKey = key;
        this.nextOffset = response.results.length;
        this.hasMore = response.hasMore === true;
      } catch (error) {
        if (revision === this.revision && !read.cancelled) {
          this.error = error instanceof Error ? error.message : '读取链接目标失败';
          if (this.results.length) this.error += '\n已保留上次结果，请重试后选择。';
        }
      } finally {
        if (this.read === read) this.read = undefined;
        if (revision === this.revision) this.loading = false;
      }
    }, immediate ? 0 : 160);
  }

  private async loadMore(explicitRetry: boolean = false): Promise<void> {
    if (!this.hasMore || this.loading || this.loadingMore || this.error ||
      (this.moreError && !explicitRetry) || this.resultsKey !== this.currentKey()) return;
    const revision = this.revision;
    const key = this.currentKey();
    const read = new ReadCancellation();
    this.moreRead = read;
    this.loadingMore = true;
    this.moreError = '';
    try {
      const response = await apiClient.get<EditorLinksResponse>(editorLinkSearchPath(this.query, {
        headingsOnly: this.headingsOnly, caseSensitive: this.caseSensitive, date: this.date, offset: this.nextOffset
      }), read);
      if (revision !== this.revision || key !== this.currentKey() || read.cancelled) return;
      if (!response || !Array.isArray(response.results)) throw new Error('链接目标响应格式异常');
      const keys = new Set(this.results.map((item: EditorLinkCandidate) =>
        JSON.stringify([item.kind, item.date, item.heading, item.sectionIndex ?? -1, item.headingId || ''])));
      const additions: EditorLinkCandidate[] = [];
      for (const item of response.results) {
        const itemKey = JSON.stringify([item.kind, item.date, item.heading, item.sectionIndex ?? -1, item.headingId || '']);
        if (!keys.has(itemKey)) { keys.add(itemKey); additions.push(item); }
      }
      this.results = this.results.concat(additions);
      this.nextOffset += response.results.length;
      this.hasMore = response.hasMore === true && response.results.length > 0;
    } catch (error) {
      if (revision === this.revision && key === this.currentKey() && !read.cancelled) {
        this.moreError = error instanceof Error ? error.message : '继续读取链接目标失败';
      }
    } finally {
      if (this.moreRead === read) { this.moreRead = undefined; this.loadingMore = false; }
    }
  }

  private chooseDate(): void {
    const revision = this.lifecycleRevision;
    const selected = this.date ? new Date(`${this.date}T00:00:00+08:00`) : new Date();
    this.getUIContext().showDatePickerDialog({
      selected,
      onDateAccept: (day: Date) => {
        if (revision !== this.lifecycleRevision) return;
        const pad = (part: number): string => part.toString().padStart(2, '0');
        this.date = `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
        this.search(true);
      }
    });
  }

  private canChoose(): boolean {
    return !this.inserting && !this.loading && !this.error && this.resultsKey === this.currentKey();
  }

  private cancel(): void {
    if (this.inserting && !this.verification) return;
    this.verification?.cancel();
    this.onClose();
  }

  private async insert(candidate: EditorLinkCandidate, wholeDay: boolean = false): Promise<void> {
    if (!this.canChoose()) return;
    const revision = this.revision;
    const alias = this.alias;
    const read = new ReadCancellation();
    this.verification = read;
    this.inserting = true;
    this.notice = '';
    try {
      const markup = editorLinkMarkup(candidate, alias, wholeDay);
      const path = editorLinkVerificationPath(candidate);
      const response = await apiClient.get<EditorLinkVerification>(path, read);
      if (read.cancelled || revision !== this.revision || alias !== this.alias) return;
      if (response?.valid !== true) {
        this.search(true);
        this.notice = response?.valid === false ? '目标日志已更新或删除，请重新选择。' :
          '请先升级工作台服务，再插入内部链接。';
        return;
      }
      this.verification = undefined;
      await this.onInsert(markup);
    } catch (error) {
      if (revision === this.revision && !read.cancelled) {
        this.notice = error instanceof Error ? error.message : '未能插入内部链接，请重试。';
      }
    } finally {
      if (revision === this.revision) {
        this.verification = undefined;
        this.inserting = false;
      }
    }
  }

  private searchKey(event: KeyEvent): boolean {
    if (event.type !== KeyType.Down) return false;
    if (event.keyCode === 2070) { this.cancel(); return true; }
    if ([2012, 2013].includes(event.keyCode) && this.results.length > 0 && this.canChoose()) {
      this.pointerActive = false;
      this.activeIndex = Math.max(0, Math.min(this.results.length - 1, this.activeIndex + (event.keyCode === 2013 ? 1 : -1)));
      this.scroller.scrollToIndex(this.activeIndex);
      return true;
    }
    if (event.keyCode === 2054 && this.activeIndex >= 0 && this.canChoose()) {
      this.insert(this.results[this.activeIndex]); return true;
    }
    return false;
  }

  @Builder
  private searchInput() {
      SearchField({ value: this.query, placeholder: this.headingsOnly ? '搜索小节标题' : '搜索日期、标题或正文', loading: this.loading,
        compact: true, showSubmit: true, allowEmptySubmit: true, focusKey: 'editor_link_search',
        showHeadingToggle: true, headingOnly: this.headingsOnly,
        showCaseToggle: true, caseSensitive: this.caseSensitive,
        showDateToggle: true, dateActive: this.date.length > 0,
        onSearchKey: (event: KeyEvent) => this.searchKey(event),
        onChange: (value: string) => { this.query = value; this.search(); },
        onSubmit: () => this.search(true),
        onClear: () => { this.query = ''; this.search(true); },
        onHeadingToggle: () => { this.headingsOnly = !this.headingsOnly; this.search(true); },
        onCaseToggle: () => { this.caseSensitive = !this.caseSensitive; this.search(true); },
        onDateToggle: () => this.chooseDate() })
  }

  @Builder
  private aliasInput() {
    Row() {
      TextInput({ text: this.alias, placeholder: '自定义显示文字（可选）' })
        .monopolizeEvents(true)
        .id('editor_link_alias').layoutWeight(1).height(36).padding(0).fontSize(13).fontColor($r('app.color.ink'))
        .accessibilityText('自定义链接文字（留空使用所选日志或小节的标题）')
        .placeholderFont({ size: 13 }).placeholderColor($r('app.color.muted'))
        .backgroundColor(Color.Transparent).border({ width: 0 })
        .onChange((value: string) => { this.alias = value; this.notice = ''; })
        .onFocus(() => this.aliasFocused = true).onBlur(() => this.aliasFocused = false)
    }.id('editor_link_alias_region').width('100%').height(40).padding({ left: 12, right: 12 })
      .backgroundColor($r('app.color.surface_soft'))
      .border({ width: 1, color: this.aliasFocused ? $r('app.color.primary') : $r('app.color.hairline') })
      .borderRadius(8).clip(true)
  }

  @Builder
  private dateFilter() {
    if (this.date) {
      Row({ space: 6 }) {
        Image($r('app.media.calendar_days')).width(13).height(13).objectFit(ImageFit.Contain)
          .colorFilter(iconTint($r('app.color.primary_active')))
        Text(this.date).fontSize(12).fontColor($r('app.color.primary_active'))
        Button({ type: ButtonType.Normal }) {
          SymbolGlyph($r('sys.symbol.xmark')).fontSize(11).fontColor([$r('app.color.muted')])
        }.id('editor_link_date_filter').width(28).height(28).padding(0).backgroundColor(Color.Transparent).borderRadius(11)
          .accessibilityText('清除日期筛选').onClick(() => { this.date = ''; this.search(true); })
      }.height(30).padding({ left: 9, right: 4 })
        .backgroundColor($r('app.color.search_toggle_active_background'))
        .border({ width: 1, color: $r('app.color.search_toggle_active_border') }).borderRadius(7)
    }
  }

  @Builder
  private searchFields() {
    if (this.narrow) {
      Column({ space: 10 }) {
        Column({ space: 8 }) {
          this.searchInput()
          this.dateFilter()
        }.id('editor_link_search_region').width('100%')
        if (!this.initialAlias) { this.aliasInput() }
      }.width('100%')
    } else {
      Row({ space: 10 }) {
        Column({ space: 8 }) {
          this.searchInput()
          this.dateFilter()
        }.id('editor_link_search_region').layoutWeight(1)
        if (!this.initialAlias) {
          Column() { this.aliasInput() }.width('35%')
        }
      }.width('100%').alignItems(VerticalAlign.Top)
    }
  }

  @Builder
  private resultFooter() {
    if (this.results.length > 0 && (this.breakpoint !== WorkspaceBreakpoint.COMPACT || this.loadingMore || this.moreError)) {
      Row() {
        if (this.loadingMore) {
          LoadingProgress().width(16).height(16).color($r('app.color.primary')).margin({ right: 7 })
          Text('正在继续加载…').fontSize(12).fontColor($r('app.color.muted'))
        } else if (this.moreError) {
          Text('加载更多失败，已保留现有结果。').id('editor_link_status').fontSize(12).fontColor($r('app.color.error')).margin({ right: 10 })
          Button('重试').id('editor_link_retry').height(30).padding({ left: 10, right: 10 }).fontSize(12)
            .backgroundColor($r('app.color.surface_soft')).fontColor($r('app.color.primary_active'))
            .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6)
            .onClick(() => this.loadMore(true))
        } else {
          Text(!this.query.trim() && !this.date ? '最近的日志与小节' :
            this.hasMore ? `已显示 ${this.results.length} 个结果，继续滚动可加载更多` :
              `已显示全部 ${this.results.length} 个结果`).fontSize(12).fontColor($r('app.color.muted'))
        }
      }.width('100%').height(this.breakpoint === WorkspaceBreakpoint.COMPACT ? 30 : 42)
        .justifyContent(this.breakpoint === WorkspaceBreakpoint.COMPACT ? FlexAlign.Start : FlexAlign.Center)
        .border({ width: { top: this.breakpoint === WorkspaceBreakpoint.COMPACT ? 0 : 1,
          bottom: 0 }, color: $r('app.color.hairline_soft') })
    }
  }

  @Builder
  private result(candidate: EditorLinkCandidate, index: number) {
    Column() {
      Row() {
        Button({ type: ButtonType.Normal }) {
          Row({ space: 10 }) {
            if (!this.narrow) {
              Image(candidate.kind === 'day' ? $r('app.media.calendar_days') : $r('app.media.tab_file_text'))
                .width(32).height(32).padding(7).colorFilter(iconTint($r('app.color.primary')))
                .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6)
            }
            Column({ space: 4 }) {
              Row({ space: 8 }) {
                Text(candidate.heading || `${candidate.date} 的日志`).fontSize(14).fontWeight(FontWeight.Medium)
                  .fontColor($r('app.color.body_strong')).maxLines(this.expandedIndex === index ? 4 : 1)
                  .textOverflow({ overflow: TextOverflow.Ellipsis }).layoutWeight(1).textAlign(TextAlign.Start)
                if (candidate.kind === 'heading') {
                  Text(candidate.date).fontSize(12).fontColor($r('app.color.muted')).textAlign(TextAlign.End)
                    .id(`editor_link_date_${index}`)
                }
              }.width('100%')
              if (this.expandedIndex === index) {
                Text(candidate.context || candidate.preview).fontSize(13).lineHeight(20)
                  .fontColor($r('app.color.body')).width('100%').textAlign(TextAlign.Start)
                  .id(`editor_link_context_${index}`)
              } else if (candidate.preview) {
                Text(candidate.preview).fontSize(13).lineHeight(19).fontColor($r('app.color.muted')).maxLines(2)
                  .textOverflow({ overflow: TextOverflow.Ellipsis }).width('100%').textAlign(TextAlign.Start)
              }
            }.layoutWeight(1)
            if (!this.narrow && !candidate.ambiguous && !candidate.unsupported) {
              Text('插入').width(28).fontSize(12).fontWeight(600).fontColor($r('app.color.primary_active'))
                .opacity(this.activeIndex === index ? 1 : 0)
            }
          }.width('100%')
        }.id(`editor_link_result_${index}`).layoutWeight(1).constraintSize({ minHeight: 60 })
          .padding({ left: this.narrow ? 8 : 11, right: 8, top: 10, bottom: 10 }).borderRadius(6)
          .backgroundColor(this.activeIndex === index ? $r('app.color.surface_soft') : Color.Transparent)
          .enabled(this.canChoose() && !candidate.ambiguous && !candidate.unsupported)
          .onHover((hover: boolean) => {
            if (!this.canChoose()) return;
            if (hover) { this.pointerActive = true; this.activeIndex = index; }
            else if (this.pointerActive && this.activeIndex === index) this.activeIndex = -1;
          })
          .onClick(() => this.insert(candidate))
        if (candidate.context || candidate.preview.length > 30) {
          Button({ type: ButtonType.Normal }) {
            SymbolGlyph(this.expandedIndex === index ? $r('sys.symbol.chevron_up') : $r('sys.symbol.chevron_down'))
              .fontSize(15).fontColor([$r('app.color.muted')])
          }.id(`editor_link_expand_${index}`).width(40).height(40).padding(0).borderRadius(6)
            .backgroundColor(Color.Transparent).enabled(this.canChoose())
            .accessibilityText(this.expandedIndex === index ? '收起上下文' : '展开上下文')
            .bindTips(this.expandedIndex === index ? '收起上下文' : '展开上下文', WORKSPACE_TIPS)
            .onClick(() => { this.expandedIndex = this.expandedIndex === index ? -1 : index; })
        }
      }.width('100%').alignItems(VerticalAlign.Top)
      if (candidate.ambiguous || candidate.unsupported) {
        Row({ space: 8 }) {
          Text(candidate.ambiguous ? '同一天有多个同名小节' : '小节标题包含不支持的字符')
            .fontSize(12).fontColor($r('app.color.muted')).layoutWeight(1)
          Button('链接整篇日志', { type: ButtonType.Normal }).id(`editor_link_day_${index}`)
            .height(40).padding({ left: 10, right: 10 }).fontSize(13).borderRadius(6)
            .fontColor($r('app.color.primary_active')).backgroundColor($r('app.color.surface_soft'))
            .enabled(this.canChoose()).onClick(() => this.insert(candidate, true))
        }.width('100%').padding({ left: 8, right: 8, bottom: 8 })
      }
    }.width('100%')
  }

  build() {
      Column() {
        if (this.breakpoint === WorkspaceBreakpoint.COMPACT) {
          Column({ space: 4 }) {
            ActionPanelHeader({ title: '插入内部链接', closeLabel: '关闭内部链接选择器', showDragBar: true,
              onClose: () => { this.cancel(); } })
            Text('选择日志或小节即可插入链接。').fontSize(12).fontColor($r('app.color.muted'))
              .width('100%')
          }.width('100%').padding({ left: 16, right: 16, top: 8, bottom: 12 })
            .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
        } else {
        Row({ space: 12 }) {
          Image($r('app.media.link_2')).width(38).height(38).padding(9).colorFilter(iconTint($r('app.color.primary')))
            .backgroundColor($r('app.color.surface_soft')).border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6)
          Column({ space: 3 }) {
            Text('插入内部链接').fontFamily(workspaceSerifFamily(this.breakpoint)).fontSize(26).fontWeight(600)
              .fontColor($r('app.color.ink'))
            Text('选择日志或小节即可插入链接。').fontSize(12).fontColor($r('app.color.muted'))
          }.layoutWeight(1).alignItems(HorizontalAlign.Start)
          Button({ type: ButtonType.Normal }) {
            SymbolGlyph($r('sys.symbol.xmark')).fontSize(16).fontColor([$r('app.color.muted')])
          }.id('editor_link_close').width(36).height(36).padding(0).borderRadius(6)
            .backgroundColor($r('app.color.surface_soft')).border({ width: 1, color: $r('app.color.hairline') })
            .accessibilityText('关闭内部链接选择器').bindTips('关闭内部链接选择器', WORKSPACE_TIPS)
            .onClick(() => this.cancel())
        }.width('100%').padding({ left: 20, right: 20, top: 18, bottom: 18 })
          .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
        }
        Column({ space: 8 }) {
          this.searchFields()
          if (this.breakpoint === WorkspaceBreakpoint.COMPACT) { this.resultFooter() }
        }.width('100%')
          .padding({ left: this.breakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 20,
            right: this.breakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 20, top: 14, bottom: 14 })
          .border({ width: { bottom: 1 }, color: $r('app.color.hairline_soft') })
        InlineStatus({ text: this.error || this.notice || (this.inserting ? '正在核对链接目标…' : ''),
          error: !!this.error || !!this.notice, loading: this.inserting, retry: !!this.error,
          onRetry: () => this.search(true) })
      if (this.loading && this.results.length === 0) {
        LoadingProgress().width(24).height(24).color($r('app.color.primary')).margin(16)
      }
      if (!this.loading && this.results.length === 0 && !this.error) {
        Text('没有匹配的日志或小节').fontSize(13).fontColor($r('app.color.muted')).padding(16)
      }
      List({ scroller: this.scroller }) {
        ForEach(this.results, (candidate: EditorLinkCandidate, index: number) => {
          ListItem() { this.result(candidate, index) }
        }, (candidate: EditorLinkCandidate, index: number) => `${JSON.stringify(candidate)}:${index}`)
      }.layoutWeight(1).width('100%').padding(8).scrollBar(BarState.Auto).id('editor_link_results')
        .onReachEnd(() => this.loadMore())
      if (this.breakpoint !== WorkspaceBreakpoint.COMPACT) { this.resultFooter() }
      }.id('editor_link_panel').width('100%').height('100%')
        .backgroundColor($r('app.color.canvas')).border({ width: 1, color: $r('app.color.hairline') })
        .borderRadius({ topLeft: 12, topRight: 12,
          bottomLeft: this.breakpoint === WorkspaceBreakpoint.COMPACT ? 0 : 12,
          bottomRight: this.breakpoint === WorkspaceBreakpoint.COMPACT ? 0 : 12 }).clip(true)
        .onAreaChange((_old, area) => this.narrow = Number(area.width) < 580)
        .onKeyEvent((event: KeyEvent) => {
          if (event.type !== KeyType.Down || event.keyCode !== 2070) return false;
          this.cancel(); return true;
        })
  }
}
