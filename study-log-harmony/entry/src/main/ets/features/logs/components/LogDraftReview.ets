import { AppModalScrim, COMPARISON_SPLIT_WIDTH, ComparisonTabs, InlineStatus, ToolbarAction, appFeedback } from '@study-log/arkui';
import { pasteboard } from '@kit.BasicServicesKit';
import { LengthMetrics } from '@kit.ArkUI';
import { KeyCode } from '@kit.InputKit';
import { webview } from '@kit.ArkWeb';
import { LogSession } from '../LogSession';
import { RevisionBridge, RevisionSelection, revisionBody, leaveRevision } from '../RevisionSelection';

@Component
export struct LogDraftReview {
  @ObjectLink session: LogSession;
  @Prop @Watch('themeChanged') themePreference: string = 'system';
  @StorageProp('systemTheme') @Watch('themeChanged') private systemTheme: string = 'light';
  @State private checking: boolean = false;
  @State private resultOpen: boolean = false;
  @State private split: boolean = false;
  @State private side: string = 'current';
  @State private error: string = '';
  @State private ready: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  private bridge: RevisionBridge = new RevisionBridge();
  private loaded: boolean = false;
  private revision: number = 0;
  private local: string = '';
  private resultDirty: boolean = false;
  onCheck: () => Promise<void> = async () => {};
  onApply: (selection: RevisionSelection) => Promise<void> = async () => {};

  aboutToAppear(): void {
    this.bridge.onModified = (revision: number, dirty: boolean, open: boolean) => {
      if (revision !== this.revision) return;
      this.resultOpen = open;
      this.resultDirty = dirty;
    };
  }

  aboutToDisappear(): void { this.loaded = false; this.revision++; }

  private dark(): boolean {
    return this.themePreference === 'dark' || (this.themePreference === 'system' && this.systemTheme === 'dark');
  }

  private themeChanged(): void {
    if (this.loaded) this.controller.runJavaScript(`document.documentElement.classList.toggle('dark', ${this.dark()})`).catch(() => {});
  }

  private layout(): string {
    return `document.documentElement.dataset.backupSide = ${JSON.stringify(this.side)};` +
      `document.documentElement.classList.toggle('single-column',${!this.split});`;
  }

  private choose(side: string): void {
    this.side = side;
    if (this.loaded) this.controller.runJavaScript(this.layout()).catch(() => {});
  }

  private async render(): Promise<void> {
    const day = this.session.reviewDay;
    if (!this.loaded || !day) return;
    const revision = ++this.revision;
    const origin = this.session.origin;
    const base = origin && origin.date === day.date && origin.fileName === day.fileName && origin.exists ?
      revisionBody(origin.content, day.date) : undefined;
    const current = revisionBody(day.content, day.date);
    this.local = this.session.text;
    this.ready = false;
    this.error = '';
    this.bridge.onApply = (sequence: number, text: string) => {
      if (!this.ready || this.checking || !this.resultOpen || sequence !== this.revision ||
        revision !== sequence || this.session.reviewDay !== day) return;
      this.checking = true;
      this.error = '';
      this.onApply(new RevisionSelection(text, this.local, day.date, current, day.version,
        day.fileName, day.exists, day.instanceId, true)).catch((error: Error) => {
        if (sequence !== this.revision) return;
        this.error = error.message || '未能带回编辑，请重试。';
        this.controller.runJavaScript('window.revisionIdle()').catch(() => {});
      }).finally(() => { this.checking = false; });
    };
    try {
      await this.controller.runJavaScript(this.layout() +
        `window.renderBackup(${JSON.stringify(current)},${JSON.stringify(this.local)},${this.dark()},'',` +
        `{revision:${revision},conflict:true,base:${JSON.stringify(base)}});`);
      if (revision === this.revision) this.ready = true;
    } catch (_) {
      if (revision === this.revision) this.error = '对照显示失败，请重新核对。';
    }
  }

  private async copyDraft(): Promise<void> {
    try {
      await pasteboard.getSystemPasteboard().setData(
        pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, this.session.text));
      appFeedback.show('已复制本机草稿', 'success');
    } catch (_) { appFeedback.show('无法复制草稿，请重试', 'error'); }
  }

  private close(): void {
    if (!this.checking) leaveRevision(this.resultDirty, () => this.session.reviewMessage = '');
  }

  private recheck(): void {
    if (this.checking) return;
    leaveRevision(this.resultDirty, () => {
      this.checking = true;
      this.error = '';
      this.resultDirty = false;
      this.resultOpen = false;
      this.onCheck().then(() => this.render()).finally(() => { this.checking = false; });
    });
  }

  build() {
    Stack() {
      AppModalScrim({ onDismiss: () => this.close() })
      Column({ space: 10 }) {
        Row({ space: 10 }) {
          Text('核对修改').fontSize(18).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
          Text(this.session.selectedDate).layoutWeight(1).fontSize(13).fontColor($r('app.color.muted'))
          ToolbarAction({ label: '关闭核对', showLabel: false, useSymbol: true,
            symbol: $r('sys.symbol.xmark'), onAction: () => this.close() })
        }.width('100%')
        if (!this.resultOpen) {
          Text(this.session.reviewMessage).width('100%').fontSize(14).fontColor($r('app.color.body'))
        }
        if (this.session.reviewDay) {
          if (!this.split && !this.resultOpen) {
            ComparisonTabs({ first: '当前已保存', second: '本机草稿',
              firstId: 'log_review_server', secondId: 'log_review_local',
              selected: this.side === 'current' ? 0 : 1,
              onChoose: (index: number) => this.choose(index === 0 ? 'current' : 'historical') })
          }
          Web({ src: $rawfile('editor/backup.html'), controller: this.controller, renderMode: RenderMode.SYNC_RENDER })
            .id('log_revision_web').width('100%').layoutWeight(1).opacity(this.ready ? 1 : 0)
            .javaScriptAccess(true).domStorageAccess(false).onlineImageAccess(false)
            .javaScriptProxy({ object: this.bridge, name: 'backupFrames', methodList: ['modified', 'apply'], controller: this.controller })
            .backgroundColor($r('app.color.canvas')).monopolizeEvents(true)
            .onOverrideUrlLoading(() => true)
            .onPageBegin(() => { this.loaded = false; this.ready = false; })
            .onPageEnd(() => { this.loaded = true; this.render(); })
        } else {
          Scroll() {
            Text(this.session.text || '草稿正文为空。').copyOption(CopyOptions.LocalDevice).fontSize(15)
              .fontColor($r('app.color.body')).width('100%').padding(12)
          }.align(Alignment.TopStart).width('100%').layoutWeight(1)
            .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
        }
        if (this.error) {
          InlineStatus({ text: this.error, error: true })
        }
        if (!this.resultOpen) {
          Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.End, space: { main: LengthMetrics.vp(6), cross: LengthMetrics.vp(6) } }) {
            ToolbarAction({ label: '复制草稿', showIcon: false, available: !!this.session.text, onAction: () => this.copyDraft() })
            ToolbarAction({ label: '重新核对', showIcon: false, busy: this.checking, onAction: () => this.recheck() })
            ToolbarAction({ label: '继续编辑', showIcon: false, available: !this.checking, onAction: () => this.close() })
          }.width('100%')
        }
      }.padding(14).width('94%').constraintSize({ maxWidth: 1120 }).height('90%')
        .onAreaChange((_old, area) => {
          const split = Number(area.width) >= COMPARISON_SPLIT_WIDTH;
          if (this.split === split) return;
          this.split = split;
          this.choose(this.side);
        })
        .backgroundColor($r('app.color.canvas')).borderRadius(12).clip(true)
        .border({ width: 1, color: $r('app.color.hairline') }).onClick(() => {})
    }.width('100%').height('100%').id('log_draft_review')
      .onKeyEvent((event: KeyEvent) => {
        if (event.type === KeyType.Down && event.keyCode === KeyCode.KEYCODE_ESCAPE) {
          event.stopPropagation(); this.close();
        }
      })
  }
}
