import { KeyCode } from '@kit.InputKit';
import { DiagnosticsPanel } from './DiagnosticsPanel';
import { AppModalFrame } from './AppModalFrame';
import { AppModalScrim } from './AppModalScrim';
import { ToolbarAction } from './ToolbarAction';
import { WorkspaceBreakpoint } from '../AppConfig';

@Component
export struct DiagnosticsDialog {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  framed: boolean = true;
  onClose: () => void = () => {};
  @Builder
  private content() {
    Stack({ alignContent: Alignment.Center }) {
      AppModalScrim({ onDismiss: this.onClose })
      Column() {
        Row() {
          Text('诊断日志').fontSize(this.breakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 18)
            .fontFamily('HarmonyOS Sans SC').fontWeight(FontWeight.Medium).fontColor($r('app.color.ink')).layoutWeight(1)
          ToolbarAction({ label: '关闭诊断日志', showLabel: false, useSymbol: true, segmented: true,
            symbol: $r('sys.symbol.xmark'), controlHeight: 48, iconWidth: 44, onAction: this.onClose })
        }.width('100%').height(56).padding({ left: 20, right: 8 }).flexShrink(0)
          .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
        DiagnosticsPanel().layoutWeight(1)
      }.width('92%').constraintSize({ maxWidth: 600, maxHeight: 640 }).height('90%')
        .backgroundColor($r('app.color.canvas')).borderRadius(12).clip(true)
        .border({ width: 1, color: $r('app.color.hairline') }).onClick(() => {})
    }.width('100%').height('100%').onKeyEvent((event: KeyEvent) => {
      if (event.type === KeyType.Down && event.keyCode === KeyCode.KEYCODE_ESCAPE) { event.stopPropagation(); this.onClose(); }
    })
  }
  build() {
    if (this.framed) { AppModalFrame({ content: (): void => this.content() }) }
    else { this.content() }
  }
}
