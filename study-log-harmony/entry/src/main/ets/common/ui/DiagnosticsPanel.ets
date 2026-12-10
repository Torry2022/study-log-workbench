import { common } from '@kit.AbilityKit';
import { util } from '@kit.ArkTS';
import { DiagnosticRecord, diagnostics } from '../diagnostics/Diagnostics';
import { diagnosticEventLabel, diagnosticOperationLabel } from '../diagnostics/DiagnosticLabels';
import { saveExport } from '../files/DocumentExport';
import { ToolbarAction } from './ToolbarAction';
import { InlineStatus } from './FeedbackStates';
import { appFeedback } from './AppFeedback';
import { InteractiveSurface, animateHover } from './InteractiveSurface';

class DiagnosticBundle { records: DiagnosticRecord[] = []; }

@Component
export struct DiagnosticsPanel {
  @State private hours: number = 24;
  @State private records: DiagnosticRecord[] = [];
  @State private busy: boolean = false;
  @State private hoveredRange: number = -1;
  @State private issue: string = '';
  aboutToAppear(): void { this.refresh(); }
  private refresh(): void {
    try {
      this.records = (JSON.parse(diagnostics.export(this.hours)) as DiagnosticBundle).records;
      this.issue = diagnostics.limited ? '存储空间受限，当前可导出已保留的记录' : '';
    } catch (_) { this.issue = '记录读取失败，请重试'; }
  }
  private time(value: number): string {
    const date = new Date(value);
    return [date.getHours(), date.getMinutes(), date.getSeconds()].map((n: number) => n.toString().padStart(2, '0')).join(':');
  }
  private day(value: number): string {
    const date = new Date(value); return (date.getMonth() + 1) + ' 月 ' + date.getDate() + ' 日';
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
    diagnostics.clear(); this.refresh();
    appFeedback.show(diagnostics.limited ? '清空失败，请重试' : '诊断记录已清空', diagnostics.limited ? 'error' : 'success');
  }
  @Builder
  private recordRow(row: DiagnosticRecord) {
    Row({ space: 12 }) {
      Column({ space: 3 }) {
        Text(this.time(row.time)).fontSize(12).fontColor($r('app.color.muted'))
        Text(this.day(row.time)).fontSize(11).fontColor($r('app.color.muted'))
      }.width(64).alignItems(HorizontalAlign.Start)
      Column({ space: 4 }) {
        Text(diagnosticEventLabel(row.event)).fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
        Text(diagnosticOperationLabel(row.operation)).fontSize(12).fontColor($r('app.color.muted'))
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      if (row.status > 0) { Text(row.status.toString()).fontSize(12).fontColor(row.status >= 400 ? $r('app.color.primary') : $r('app.color.muted')) }
    }.width('100%').constraintSize({ minHeight: 54 }).padding({ left: 14, right: 14, top: 10, bottom: 10 })
  }
  build() {
    Column() {
      Scroll() {
        Column({ space: 0 }) {
          Text('遇到问题时，导出这台设备的运行记录供维护者排查').fontSize(14).lineHeight(22).fontColor($r('app.color.body')).width('100%')
          Text('时间范围').fontSize(13).fontColor($r('app.color.muted')).width('100%').margin({ top: 20, bottom: 10 })
          Row({ space: 4 }) {
            ForEach([1, 24, 72, 0], (hours: number) => {
              Button(hours === 1 ? '1 小时' : hours === 24 ? '24 小时' : hours === 72 ? '3 天' : '全部', { type: ButtonType.Normal })
                .fontSize(13).fontWeight(FontWeight.Medium).fontColor(this.hours === hours ? $r('app.color.primary') : $r('app.color.muted'))
                .height(36).layoutWeight(1).padding(4)
                .border({ width: this.hours === hours ? 1 : 0, color: $r('app.color.hairline') })
                .borderRadius(8).clip(true)
                .attributeModifier(new InteractiveSurface(this.hours === hours ? $r('app.color.canvas') : Color.Transparent, this.hoveredRange === hours))
                .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hoveredRange = hover ? hours : -1))
                .enabled(!this.busy).onClick(() => { this.hours = hours; this.refresh(); })
            })
          }.width('100%').padding(4).backgroundColor($r('app.color.surface_soft')).borderRadius(10)
          Row({ space: 8 }) {
            Text('记录预览').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink')).layoutWeight(1)
            Text(this.records.length + ' 条记录').fontSize(12).fontColor($r('app.color.muted'))
            ToolbarAction({ label: '刷新记录', showLabel: false, segmented: true, useSymbol: true,
              symbol: $r('sys.symbol.arrow_clockwise'), controlHeight: 36, iconWidth: 36, onAction: () => this.refresh() })
          }.width('100%').margin({ top: 16, bottom: 8 })
          Column() {
            if (this.records.length > 0) {
              ForEach(this.records.slice(-4).reverse(), (row: DiagnosticRecord, index: number) => {
                if (index > 0) { Divider().color($r('app.color.hairline')) }
                this.recordRow(row)
              })
            } else {
              Column({ space: 8 }) {
                Text('当前时段暂无记录').fontSize(14).fontColor($r('app.color.body'))
                Text('后续运行事件会显示在这里').fontSize(12).fontColor($r('app.color.muted'))
              }.width('100%').height(216).justifyContent(FlexAlign.Center)
            }
          }.width('100%').constraintSize({ minHeight: 216 }).backgroundColor($r('app.color.surface_soft'))
            .borderRadius(12).clip(true).border({ width: 1, color: $r('app.color.hairline') })
          Text('预览最近 4 条，导出文件包含所选时段的全部记录').fontSize(12).lineHeight(18).fontColor($r('app.color.muted')).width('100%').margin({ top: 9 })
          Text('记录保留 7 天，包含时间、版本、请求状态和操作事件').fontSize(12).lineHeight(19).fontColor($r('app.color.muted')).width('100%').margin({ top: 18 })
          InlineStatus({ text: this.issue, compact: true, error: true })
        }.width('100%').alignItems(HorizontalAlign.Start).padding({ top: 18, bottom: 18, left: 20, right: 20 })
      }.width('100%').layoutWeight(1).scrollBar(BarState.Auto)
      Row() {
        ToolbarAction({ label: '清空记录', showIcon: false, segmented: true, controlHeight: 44,
          available: !this.busy && this.records.length > 0, onAction: () => this.clear() })
        Blank()
        ToolbarAction({ label: '导出日志', useSymbol: true, symbol: $r('sys.symbol.square_and_arrow_down'), primary: true, controlHeight: 44,
          available: !this.busy && this.records.length > 0, busy: this.busy, onAction: () => this.exportFile() })
      }.width('100%').padding({ left: 20, right: 20, top: 12, bottom: 12 }).flexShrink(0)
        .border({ width: { top: 1 }, color: $r('app.color.hairline') })
    }.width('100%').height('100%')
  }
}
