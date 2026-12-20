import {
  AppModalScrim, COMPARISON_SPLIT_WIDTH, ComparisonTabs, ContentLoadingState, LoadFailure,
  ToolbarAction, WorkspaceBreakpoint
} from '@study-log/arkui';
import { webview } from '@kit.ArkWeb';
import { KeyCode } from '@kit.InputKit';

@Component
export struct LogHighlightReview {
  @Prop original: string = '';
  @Prop highlighted: string = '';
  @Prop date: string = '';
  @Prop available: boolean = false;
  @Prop themePreference: string = 'system';
  @StorageProp('systemTheme') private systemTheme: string = 'light';
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @State private maximized: boolean = false;
  @State private split: boolean = false;
  @State private comparisonSide: string = 'historical';
  @State private webContentReady: boolean = false;
  @State private previewError: boolean = false;
  private webPageReady: boolean = false;
  private controller: webview.WebviewController = new webview.WebviewController();
  onClose: () => void = () => {};
  onApply: () => void = () => {};

  private toggleMaximized(): void {
    this.getUIContext().animateTo({ duration: 260, curve: Curve.EaseInOut }, () => {
      this.maximized = !this.maximized;
    });
  }

  private desktop(): boolean {
    return this.breakpoint === WorkspaceBreakpoint.LARGE || this.breakpoint === WorkspaceBreakpoint.EXTRA_LARGE;
  }

  private fullscreen(): boolean { return !this.desktop() || this.maximized; }

  private comparisonLayout(): string {
    return `document.documentElement.dataset.backupSide = ${JSON.stringify(this.comparisonSide)};` +
      `document.documentElement.classList.toggle('single-column', ${!this.split});`;
  }

  private selectComparisonSide(side: string): void {
    this.comparisonSide = side;
    if (!this.webPageReady) return;
    this.controller.runJavaScript(this.comparisonLayout()).catch(() => {
      this.webContentReady = false;
      this.previewError = true;
    });
  }

  private async render(): Promise<void> {
    const dark = this.themePreference === 'dark' || (this.themePreference === 'system' && this.systemTheme === 'dark');
    this.webPageReady = true;
    this.webContentReady = false;
    this.previewError = false;
    try {
      await this.controller.runJavaScript(this.comparisonLayout() +
        `document.documentElement.classList.add('highlight-review');` +
        `window.renderBackup(${JSON.stringify(this.original)},${JSON.stringify(this.highlighted)},${dark});` +
        `document.querySelector('header>div:first-child').textContent='原文';` +
        `document.querySelector('header>div:last-child').textContent='标注后';`);
      this.webContentReady = !this.previewError;
    } catch {
      this.previewError = true;
    }
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      AppModalScrim({ onDismiss: this.onClose })
      Column() {
        Row({ space: 12 }) {
          Text('重点标注对照').fontSize(18).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink')).layoutWeight(1)
          Text(this.date).fontSize(12).fontColor($r('app.color.muted'))
          if (this.desktop()) {
            ToolbarAction({ label: this.maximized ? '还原标注对照窗口' : '最大化标注对照窗口', showLabel: false,
              icon: this.maximized ? $r('app.media.minimize_2') : $r('app.media.maximize_2'),
              onAction: () => this.toggleMaximized() }).id('log_ai_review_maximize')
          }
          ToolbarAction({ label: '关闭标注对照', showLabel: false, useSymbol: true,
            symbol: $r('sys.symbol.xmark'), onAction: this.onClose }).id('log_ai_review_close')
        }.width('100%').padding(16)
        if (!this.split) {
          Column() {
            ComparisonTabs({ first: '原文', second: '标注后',
              firstId: 'log_ai_review_original', secondId: 'log_ai_review_highlighted',
              selected: this.comparisonSide === 'current' ? 0 : 1,
              onChoose: (index: number) => this.selectComparisonSide(index === 0 ? 'current' : 'historical') })
          }.width('100%').padding({ left: 16, right: 16, bottom: 12 })
        }
        Stack() {
          Web({ src: $rawfile('editor/backup.html'), controller: this.controller, renderMode: RenderMode.SYNC_RENDER })
            .width('100%').height('100%').opacity(this.webContentReady ? 1 : 0)
            .javaScriptAccess(true).domStorageAccess(false).onlineImageAccess(false)
            .backgroundColor($r('app.color.canvas')).monopolizeEvents(true)
            .onOverrideUrlLoading(() => true)
            .onPageBegin(() => { this.webPageReady = false; this.webContentReady = false; })
            .onPageEnd(() => this.render())
          if (this.previewError) {
            LoadFailure({ title: '无法显示标注对照', message: '当前草稿未修改。',
              onRetry: () => this.render() })
          } else if (!this.webContentReady) {
            ContentLoadingState({ text: '正在显示标注对照…' })
          }
        }.width('100%').layoutWeight(1)
        Row({ space: 12 }) {
          Text(this.available ? '应用后仍需保存日志。' : '日志已变化，请关闭后重新标注。')
            .layoutWeight(1).fontSize(12).fontColor($r('app.color.muted'))
          ToolbarAction({ label: '应用标注', icon: $r('app.media.check'), primary: true,
            available: this.available && this.webContentReady, onAction: this.onApply }).id('log_ai_apply_highlight')
        }.width('100%').padding(16)
      }.width(this.fullscreen() ? '100%' : '92%')
        .constraintSize({ maxWidth: this.fullscreen() ? '100%' : 1120 }).height(this.fullscreen() ? '100%' : '85%')
        .backgroundColor($r('app.color.canvas')).borderRadius(this.fullscreen() ? 0 : 12).clip(true)
        .border({ width: this.fullscreen() ? 0 : 1, color: $r('app.color.hairline') }).onClick(() => {})
        .onAreaChange((_old, area) => {
          const split = Number(area.width) >= COMPARISON_SPLIT_WIDTH;
          if (this.split === split) return;
          this.split = split;
          this.selectComparisonSide(this.comparisonSide);
        })
    }.width('100%').height('100%').id('log_ai_review')
      .onKeyEvent((event: KeyEvent) => {
        if (event.type === KeyType.Down && event.keyCode === KeyCode.KEYCODE_ESCAPE) {
          event.stopPropagation(); this.onClose();
        }
      })
  }
}
