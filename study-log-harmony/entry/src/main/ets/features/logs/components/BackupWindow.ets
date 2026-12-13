import { KeyCode } from '@kit.InputKit';
import { WorkspaceBreakpoint } from '../../../common/AppConfig';
import { AppModalScrim } from '../../../common/ui/AppModalScrim';
import { iconTint } from '../../../common/ui/IconTint';
import { ToolbarAction } from '../../../common/ui/ToolbarAction';
import { workspaceSerifFamily } from '../../../common/ui/Typography';
import { SearchPageHeader } from '../../../common/ui/WorkspaceChrome';

@Component
export struct BackupVersionRow {
  @Prop timestamp: string;
  @Prop order: string;
  @Prop sizeLabel: string;
  @Prop active: boolean;
  @Prop sidebar: boolean;
  @Prop busy: boolean;
  onSelect: () => void = () => {};

  build() {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 10 }) {
        Column({ space: 3 }) {
          Text(this.timestamp).fontSize(this.sidebar ? 13 : 14).fontWeight(FontWeight.Medium)
            .fontColor(this.active ? $r('app.color.primary') : $r('app.color.ink'))
          if (this.order) {
            Text(this.order).fontSize(12).fontColor($r('app.color.muted'))
          }
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        Text(this.sizeLabel).fontSize(12).fontColor($r('app.color.muted'))
        if (!this.sidebar) {
          SymbolGlyph($r('sys.symbol.chevron_right')).fontSize(12).fontColor([$r('app.color.muted')])
        }
      }.width('100%')
    }.width('100%').constraintSize({ minHeight: 46 }).padding({ left: 10, right: 10, top: 9, bottom: 9 })
      .borderRadius(6).backgroundColor(this.active ? $r('app.color.primary_tint') : Color.Transparent)
      .enabled(!this.busy).onClick(this.onSelect)
  }
}

@Component
export struct BackupVersionGroup {
  @Prop title: string;
  @BuilderParam rows: () => void;

  build() {
    Column({ space: 2 }) {
      Text(this.title).fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.muted'))
        .padding({ left: 10, top: 8, bottom: 4 })
      this.rows()
    }.width('100%').alignItems(HorizontalAlign.Start).padding(6).borderRadius(8)
      .backgroundColor($r('app.color.surface_soft')).border({ width: 1, color: $r('app.color.hairline') })
  }
}

@Component
export struct BackupComparisonTabs {
  @Prop version: string;
  @Prop comparisonSide: string;
  onChoose: (side: string) => void = () => {};

  build() {
    Column({ space: 9 }) {
      Row({ space: 8 }) {
        Text('备份时间').fontSize(12).fontColor($r('app.color.muted'))
        Text(this.version).fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.body'))
          .layoutWeight(1).textAlign(TextAlign.End)
      }.width('100%')
      Row({ space: 0 }) {
        ForEach(['current', 'historical'], (side: string) => {
          Button(side === 'current' ? '当前内容' : '历史内容', { type: ButtonType.Normal })
            .layoutWeight(1).height(38).fontSize(13).fontWeight(FontWeight.Medium)
            .fontColor(this.comparisonSide === side ? $r('app.color.ink') : $r('app.color.muted'))
            .backgroundColor(this.comparisonSide === side ? $r('app.color.canvas') : Color.Transparent)
            .borderRadius(6).id(`backup_side_${side}`)
            .onClick(() => this.onChoose(side))
        }, (side: string) => side)
      }.width('100%').padding(2)
        .backgroundColor($r('app.color.surface_soft'))
        .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
    }.width('100%').padding({ left: 16, right: 16, top: 12, bottom: 12 })
      .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
  }
}

@Component
export struct BackupWindow {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @Prop date: string;
  @Prop comparing: boolean;
  @Prop loading: boolean;
  @Prop listError: string;
  @Prop empty: boolean;
  onRetry: () => void = () => {};
  @Prop busy: boolean;
  @State private maximized: boolean = false;
  private versionScroller: Scroller = new Scroller();
  private listOffset: number = 0;
  @Link split: boolean;
  @BuilderParam versions: () => void;
  @BuilderParam comparison: () => void;
  onBack: () => void = () => {};
  onClose: () => void = () => {};
  onLayoutChange: () => void = () => {};

  private desktop(): boolean {
    return this.breakpoint === WorkspaceBreakpoint.LARGE || this.breakpoint === WorkspaceBreakpoint.EXTRA_LARGE;
  }

  private fullscreen(): boolean { return this.comparing && (!this.desktop() || this.maximized); }

  @Builder
  private header() {
    if (!this.comparing || this.split) {
      Row({ space: 12 }) {
        Image($r('app.media.database_backup')).width(23).height(23)
          .colorFilter(iconTint($r('app.color.primary')))
        Column({ space: 4 }) {
          Text('日志历史版本').fontFamily(workspaceSerifFamily(this.breakpoint)).fontSize(24)
            .fontColor($r('app.color.ink'))
          Text(this.date + ' 的日志').fontSize(12).fontColor($r('app.color.muted'))
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        if (this.comparing && this.desktop()) {
          ToolbarAction({ label: this.maximized ? '还原历史版本窗口' : '最大化历史版本窗口', showLabel: false,
            icon: this.maximized ? $r('app.media.minimize_2') : $r('app.media.maximize_2'),
            onAction: () => this.getUIContext().animateTo({ duration: 260, curve: Curve.EaseInOut }, () => {
              this.maximized = !this.maximized;
            }) })
        }
        ToolbarAction({ label: '关闭日志历史版本', showLabel: false, useSymbol: true,
          controlHeight: 36, iconWidth: 36,
          symbol: $r('sys.symbol.xmark'), available: !this.busy, onAction: this.onClose }).id('backup_close')
      }.width('100%').padding({ left: 22, right: 18, top: 15, bottom: 15 }).flexShrink(0)
        .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
    } else {
      SearchPageHeader({ title: '版本对比', backLabel: '返回版本列表', backId: 'backup_back',
        backAvailable: !this.busy, onBack: this.onBack })
    }
  }

  @Builder
  private list() {
    Scroll(this.versionScroller) {
      Column({ space: 12 }) {
        if (this.loading) {
          Row({ space: 10 }) {
            LoadingProgress().width(20).height(20).color($r('app.color.primary'))
            Text('正在读取历史版本').fontSize(14).fontColor($r('app.color.muted'))
          }.width('100%').justifyContent(FlexAlign.Center).padding(24)
        } else if (this.listError) {
          Text(this.listError).fontSize(14).fontColor($r('app.color.error'))
          ToolbarAction({ label: '重试', icon: $r('app.media.refresh_cw'), onAction: this.onRetry })
        } else {
          if (this.empty) {
            Text('这一天还没有历史版本').width('100%').padding(24)
              .textAlign(TextAlign.Center).fontSize(14).fontColor($r('app.color.muted'))
          }
          this.versions()
        }
      }.width('100%').alignItems(HorizontalAlign.Start).padding(this.comparing ? 12 : 18)
    }.id('backup_versions').width(this.comparing ? 264 : '100%')
      .height(this.comparing ? '100%' : LayoutPolicy.wrapContent).flexShrink(1)
      .constraintSize({ maxHeight: this.comparing ? '100%' : 560 })
      .align(Alignment.TopStart).scrollBar(BarState.Auto)
      .initialOffset({ xOffset: 0, yOffset: this.listOffset })
      .onScrollStop(() => this.listOffset = Math.max(0, this.versionScroller.currentOffset().yOffset))
      .border({ width: this.comparing ? { right: 1 } : 0, color: $r('app.color.hairline') })
  }

  @Builder
  private surface() {
    Flex({ direction: FlexDirection.Column, alignItems: ItemAlign.Center }) {
      this.header()
      if (this.comparing) {
        Row() {
          if (this.split) {
            this.list()
          }
          Column() { this.comparison() }.layoutWeight(1).height('100%')
        }.width('100%').layoutWeight(1)
      } else {
        this.list()
      }
    }.width(this.fullscreen() ? '100%' : this.comparing ? '92%' : this.desktop() ? '46%' : '94%')
      .height(this.fullscreen() ? '100%' : this.comparing ? '85%' : LayoutPolicy.wrapContent)
      .constraintSize({ minWidth: this.desktop() && !this.comparing ? 520 : 0,
        maxWidth: this.fullscreen() ? '100%' : this.comparing ? 1120 : this.desktop() ? 640 : 540,
        maxHeight: this.comparing ? '100%' : this.desktop() ? '78%' : '90%' })
      .backgroundColor($r('app.color.canvas')).borderRadius(this.fullscreen() ? 0 : 12).clip(true)
      .border({ width: this.fullscreen() ? 0 : 1, color: $r('app.color.hairline') })
      .id('backup_dialog_surface')
      .onAreaChange((_old, area) => {
        const split = Number(area.width) >= 760;
        if (this.split === split) return;
        this.split = split;
        this.onLayoutChange();
      })
      .onKeyEvent((event: KeyEvent) => {
        if (event.type !== KeyType.Down || event.keyCode !== KeyCode.KEYCODE_ESCAPE) return false;
        this.onBack();
        return true;
      })
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      if (!this.fullscreen()) {
        AppModalScrim({ onDismiss: () => { if (!this.busy) this.onClose(); } })
      }
      this.surface()
    }.width('100%').height('100%').id('backup_dialog_viewport')
  }
}
