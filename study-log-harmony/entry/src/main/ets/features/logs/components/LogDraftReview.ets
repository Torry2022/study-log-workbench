import { AppModalScrim, SegmentIndicator, ToolbarAction, appFeedback } from '@study-log/arkui';
import { pasteboard } from '@kit.BasicServicesKit';
import { LengthMetrics } from '@kit.ArkUI';
import { KeyCode } from '@kit.InputKit';
import { LogSession } from '../LogSession';
import { dayHeadingPrefix } from '../LogDayBody';

@Component
export struct LogDraftReview {
  @ObjectLink session: LogSession;
  @State private selected: number = 1;
  @State private checking: boolean = false;
  private scroller: Scroller = new Scroller();
  onCheck: () => Promise<void> = async () => {};

  private content(): string {
    if (this.selected === 2) {
      if (!this.session.origin) return '这份草稿没有记录编辑前的原文。';
      if (!this.session.origin.exists) return '开始编辑时，这一天还没有日志。';
    } else if (this.selected === 0) {
      return this.session.text || '草稿正文为空。';
    } else {
      if (!this.session.reviewDay) return '暂时无法读取已保存的版本。';
      if (!this.session.reviewDay.exists) return '这一天没有已保存的日志。';
    }
    const raw = (this.selected === 2 ? this.session.origin?.content : this.session.reviewDay?.content) ?? '';
    const markdown = raw.replace(/\r\n?/g, '\n');
    return markdown.slice(dayHeadingPrefix(markdown, this.session.selectedDate).length) || '日志正文为空。';
  }

  private async copyDraft(): Promise<void> {
    try {
      await pasteboard.getSystemPasteboard().setData(
        pasteboard.createData(pasteboard.MIMETYPE_TEXT_PLAIN, this.session.text));
      appFeedback.show('已复制本机草稿', 'success');
    } catch (_) { appFeedback.show('无法复制草稿，请重试', 'error'); }
  }

  private close(): void {
    if (!this.checking) this.session.reviewMessage = '';
  }

  @Builder
  private tab(index: number, label: string, id: string) {
    Button(label, { type: ButtonType.Normal })
      .layoutWeight(1).height(38).fontSize(13).fontWeight(FontWeight.Medium)
      .fontColor(this.selected === index ? $r('app.color.ink') : $r('app.color.muted'))
      .backgroundColor(Color.Transparent).borderRadius(6).id(id)
      .onClick(() => { this.selected = index; this.scroller.scrollEdge(Edge.Top); })
  }

  build() {
    Stack() {
      AppModalScrim({ onDismiss: () => this.close() })
      Column({ space: 12 }) {
        Row({ space: 10 }) {
          Text('核对日志').fontSize(18).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
          Text(this.session.selectedDate).layoutWeight(1).fontSize(13).fontColor($r('app.color.muted'))
          ToolbarAction({ label: '关闭核对', showLabel: false, useSymbol: true,
            symbol: $r('sys.symbol.xmark'), onAction: () => this.close() })
        }.width('100%')
        Text(this.session.reviewMessage).width('100%').fontSize(14).fontColor($r('app.color.body'))
        Stack() {
          SegmentIndicator({ selected: this.selected, count: this.session.origin ? 3 : 2, inset: 2 })
          Row() {
            this.tab(0, '本机草稿', 'log_review_local')
            this.tab(1, '已保存', 'log_review_server')
            if (this.session.origin) {
              this.tab(2, '编辑前', 'log_review_original')
            }
          }.width('100%').padding(2)
        }.width('100%').height(44).backgroundColor($r('app.color.surface_soft'))
          .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
        Scroll(this.scroller) {
          Text(this.content()).copyOption(CopyOptions.LocalDevice).fontSize(15).fontColor($r('app.color.body'))
            .width('100%').padding(12)
        }.align(Alignment.TopStart).width('100%').layoutWeight(1)
          .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
        Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.End, space: { main: LengthMetrics.vp(6), cross: LengthMetrics.vp(6) } }) {
          ToolbarAction({ label: '复制草稿', showIcon: false, available: !!this.session.text, onAction: () => this.copyDraft() })
          ToolbarAction({ label: '重新核对', showIcon: false, busy: this.checking, onAction: () => {
            if (this.checking) return;
            this.checking = true;
            this.onCheck().finally(() => { this.checking = false; });
          } })
          ToolbarAction({ label: '继续编辑', showIcon: false, primary: true, available: !this.checking, onAction: () => this.close() })
        }.width('100%')
      }.padding(14).width('94%').constraintSize({ maxWidth: 880 }).height('90%')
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
