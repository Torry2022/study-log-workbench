import { InlineStatus, InteractiveSurface, ToolbarAction, animateHover, appFeedback } from '@study-log/arkui';
import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { DiagnosticRecord, diagnostics } from '../diagnostics/Diagnostics';
import { saveExport } from '../files/DocumentExport';
import { apiClient } from '../network/ApiClient';

class DiagnosticBundle { records: DiagnosticRecord[] = []; }

@Component
export struct DiagnosticsPanel {
  @State private hours: number = 24;
  @State private recordCount: number = 0;
  @State private busy: boolean = false;
  @State private confirmClear: boolean = false;
  @State private hoveredRange: number = -1;
  @State private issue: string = '';
  private revision: number = 0;
  aboutToAppear(): void { this.runAction('read'); }
  aboutToDisappear(): void { this.revision++; }

  private async runAction(action: 'read' | 'export' | 'clear'): Promise<void> {
    if (this.busy) return;
    const revision = this.revision;
    const binding = apiClient.getConnectionBinding();
    const current = (): boolean => this.revision === revision && apiClient.getConnectionBinding() === binding;
    this.busy = true;
    if (action === 'read') this.recordCount = 0;
    this.issue = '';
    try {
      const active = await apiClient.confirmSession().catch(() => false);
      if (!current()) return;
      if (!active) {
        this.issue = '无法确认登录状态，请检查网络后重试';
        return;
      }
      if (action === 'clear') this.clear();
      else if (action === 'export') await this.exportFile(current);
      else this.refresh();
    } finally {
      if (this.revision === revision) this.busy = false;
    }
  }

  private refresh(): void {
    try {
      this.recordCount = (JSON.parse(diagnostics.export(this.hours)) as DiagnosticBundle).records.length;
      this.issue = diagnostics.limited ? '存储空间受限，当前可导出已保留的记录' : '';
    } catch (_) { this.recordCount = 0; this.issue = '记录读取失败，请重新打开窗口'; }
  }
  private async exportFile(current: () => boolean): Promise<void> {
    try {
      const data = new util.TextEncoder().encodeInto(diagnostics.export(this.hours)).buffer as ArrayBuffer;
      const context = this.getUIContext().getHostContext() as common.UIAbilityContext;
      if (await saveExport(context, 'study-log-diagnostics.json', data, current))
        appFeedback.show('诊断文件已导出', 'success');
    } catch (_) { this.issue = '导出失败，请重试'; }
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
                .enabled(!this.busy && !this.confirmClear).onClick(() => { this.hours = hours; this.runAction('read'); })
            })
          }.width('100%').padding(4).backgroundColor($r('app.color.surface_soft')).borderRadius(10)
          Text(this.busy && !this.recordCount ? '正在读取记录' : this.recordCount ? '所选范围内有 ' + this.recordCount + ' 条记录' : '所选范围内暂无记录')
            .fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink')).width('100%').margin({ top: 18 })
          if (!this.confirmClear) {
            Text('文件包含操作时间、应用版本、请求状态和运行事件。日志正文、搜索词、账号和凭据不会写入。文件保存到本机。')
              .fontSize(13).lineHeight(20).fontColor($r('app.color.muted')).width('100%').margin({ top: 10 })
          }
          InlineStatus({ text: this.issue, compact: true, error: true })
        }.width('100%').alignItems(HorizontalAlign.Start).padding({ top: 18, bottom: 18, left: 16, right: 16 }).constraintSize({ maxWidth: 600 })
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
          ToolbarAction({ label: '确认清空', showIcon: false, danger: true, controlHeight: 44,
            available: !this.busy, busy: this.busy, onAction: () => this.runAction('clear') })
        } else {
          ToolbarAction({ label: '导出日志', useSymbol: true, symbol: $r('sys.symbol.square_and_arrow_down'), primary: true, controlHeight: 44,
            available: !this.busy && this.recordCount > 0, busy: this.busy && this.recordCount > 0, onAction: () => this.runAction('export') })
        }
      }.width('100%').padding({ left: 20, right: 20, top: 12, bottom: 12 }).flexShrink(0)
        .border({ width: { top: 1 }, color: $r('app.color.hairline') })
    }.width('100%').height('100%')
  }
}
