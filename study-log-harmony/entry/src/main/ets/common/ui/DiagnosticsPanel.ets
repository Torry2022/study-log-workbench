import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { DiagnosticRecord, diagnostics } from '../diagnostics/Diagnostics';
import { saveExport } from '../files/DocumentExport';
import { ToolbarAction } from './ToolbarAction';
import { InlineStatus } from './FeedbackStates';
import { appFeedback } from './AppFeedback';
import { InteractiveSurface, animateHover } from './InteractiveSurface';

class DiagnosticBundle { records: DiagnosticRecord[] = []; }

@Component
export struct DiagnosticsPanel {
  @Prop embedded: boolean = false;
  @State private hours: number = 24;
  @State private recordCount: number = 0;
  @State private busy: boolean = false;
  @State private confirmClear: boolean = false;
  @State private hoveredRange: number = -1;
  @State private issue: string = '';
  aboutToAppear(): void { this.refresh(); }
  private refresh(): void {
    try {
      this.recordCount = (JSON.parse(diagnostics.export(this.hours)) as DiagnosticBundle).records.length;
      this.issue = diagnostics.limited ? '存储空间受限，当前可导出已保留的记录' : '';
    } catch (_) { this.recordCount = 0; this.issue = '记录读取失败，请重新打开窗口'; }
  }
  private async exportFile(): Promise<void> {
    this.busy = true;
    try {
      const data = new util.TextEncoder().encodeInto(diagnostics.export(this.hours)).buffer as ArrayBuffer;
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
      if (await saveExport(context, 'study-log-diagnostics.json', data, () => true))
        appFeedback.show('诊断文件已导出', 'success');
    } catch (_) { this.issue = '导出失败，请重试'; }
    finally { this.busy = false; }
  }
  private clear(): void {
    this.confirmClear = false;
    diagnostics.clear();
    if (diagnostics.limited) {
      this.issue = '清空失败，请重试';
      return;
    }
    this.recordCount = 0; this.issue = '';
    appFeedback.show('诊断记录已清空', 'success');
  }
  build() {
    Column() {
      Scroll() {
        Column({ space: 0 }) {
          Text('导出范围').fontSize(13).fontColor($r('app.color.muted')).width('100%').margin({ bottom: 10 })
          Row({ space: 4 }) {
            ForEach([1, 24, 72, 0], (hours: number) => {
              Button(hours === 1 ? '1 小时' : hours === 24 ? '24 小时' : hours === 72 ? '3 天' : '7 天', { type: ButtonType.Normal })
                .fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.hours === hours ? $r('app.color.primary') : $r('app.color.muted'))
                .height(36).layoutWeight(1).padding(4)
                .border({ width: this.hours === hours ? 1 : 0, color: $r('app.color.hairline') })
                .borderRadius(8).clip(true)
                .attributeModifier(new InteractiveSurface(this.hours === hours ? $r('app.color.canvas') : Color.Transparent, this.hoveredRange === hours))
                .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hoveredRange = hover ? hours : -1))
                .enabled(!this.busy && !this.confirmClear).onClick(() => { this.hours = hours; this.refresh(); })
            })
          }.width('100%').padding(4).backgroundColor($r('app.color.surface_soft')).borderRadius(10)
          Text(this.recordCount ? '所选范围内有 ' + this.recordCount + ' 条记录' : '所选范围内暂无记录')
            .fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink')).width('100%').margin({ top: 18 })
          if (!this.confirmClear) {
            Text('文件包含操作时间、应用版本、请求状态和运行事件。日志正文、搜索词、账号和凭据不会写入。文件保存到本机。')
              .fontSize(13).lineHeight(20).fontColor($r('app.color.muted')).width('100%').margin({ top: 10 })
          }
          InlineStatus({ text: this.issue, compact: true, error: true })
        }.width('100%').alignItems(HorizontalAlign.Start).padding({ top: 18, bottom: 18, left: this.embedded ? 16 : 20, right: this.embedded ? 16 : 20 }).constraintSize({ maxWidth: 600 })
      }.width('100%').layoutWeight(1).align(Alignment.Top).scrollBar(BarState.Auto)
      if (this.confirmClear) {
        Text('将清空本机保留的全部诊断记录，包括所选范围以外的记录。学习日志不受影响。')
          .fontSize(14).lineHeight(21).fontColor($r('app.color.ink')).width('100%').padding({ left: 20, right: 20, top: 8, bottom: 12 })
      }
      Row() {
        ToolbarAction({ label: this.confirmClear ? '取消' : '清空记录', showIcon: false, segmented: true, controlHeight: 44,
          available: !this.busy && this.recordCount > 0, onAction: () => { this.confirmClear = !this.confirmClear; } })
        Blank()
        if (this.confirmClear) {
          ToolbarAction({ label: '确认清空', showIcon: false, danger: true, controlHeight: 44, onAction: () => this.clear() })
        } else {
          ToolbarAction({ label: '导出日志', useSymbol: true, symbol: $r('sys.symbol.square_and_arrow_down'), primary: true, controlHeight: 44,
            available: !this.busy && this.recordCount > 0, busy: this.busy, onAction: () => this.exportFile() })
        }
      }.width('100%').padding({ left: 20, right: 20, top: 12, bottom: 12 }).flexShrink(0)
        .border({ width: { top: 1 }, color: $r('app.color.hairline') })
    }.width('100%').height('100%')
  }
}
