import { EditorDraft } from '../storage/EditorDraftStore';
import { AppModalScrim } from './AppModalScrim';
import { ToolbarAction } from './ToolbarAction';

@Component
export struct EditorDraftRecovery {
  @Prop drafts: EditorDraft[] = [];
  @State selected: number = 0;
  @State private panelWidth: number = 340;
  onContinue: (draft: EditorDraft) => void = () => {};
  onKeep: () => void = () => {};
  onDiscard: (draft: EditorDraft) => void = () => {};

  private current(): EditorDraft { return this.drafts[Math.min(this.selected, this.drafts.length - 1)]; }

  private dateLabel(draft: EditorDraft): string {
    if (!draft.updatedAt) return '';
    const date = new Date(draft.updatedAt);
    const pad = (value: number): string => value.toString().padStart(2, '0');
    return `暂存于 ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  private returnHint(draft: EditorDraft): string {
    if (draft.kind === 'log') return '保留后，重新进入这篇日志的编辑模式即可找回。';
    if (!draft.baseVersion) return '保留后，再点「新建随记」即可找回。';
    return '保留后，重新编辑这条随记即可找回。';
  }

  @Builder
  private discardAction() {
    ToolbarAction({ label: '丢弃修改', danger: true, showIcon: false, onAction: () => this.onDiscard(this.current()) })
  }

  @Builder
  private keepAndContinue() {
    Row({ space: 8 }) {
      ToolbarAction({ label: '保留草稿', showIcon: false, onAction: this.onKeep })
      ToolbarAction({ label: '继续编辑', primary: true, showIcon: false, onAction: () => this.onContinue(this.current()) })
    }
  }

  build() {
    Stack() {
      AppModalScrim({ onDismiss: this.onKeep })
      if (this.drafts.length > 0) {
        Column({ space: 18 }) {
          Row() {
            Text('有未保存的编辑').fontSize(20).fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.ink')).layoutWeight(1)
            ToolbarAction({ label: '关闭', useSymbol: true, symbol: $r('sys.symbol.xmark'),
              showLabel: false, onAction: this.onKeep })
          }.width('100%')
          Text('上次的修改还没保存，已暂存在这台设备上。')
            .fontSize(14).lineHeight(22).fontColor($r('app.color.body'))
          Column({ space: 5 }) {
            if (this.drafts.length > 1) {
              Select(this.drafts.map((draft: EditorDraft): SelectOption => ({ value: draft.label })))
                .selected(Math.min(this.selected, this.drafts.length - 1)).width('100%')
                .onSelect((index: number) => this.selected = index)
            } else {
              Text(this.current().label).fontSize(15).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
            }
            if (this.current().updatedAt > 0) {
              Text(this.dateLabel(this.current())).fontSize(12).fontColor($r('app.color.muted'))
            }
          }.width('100%').alignItems(HorizontalAlign.Start)
          Text(this.returnHint(this.current())).fontSize(13).lineHeight(20).fontColor($r('app.color.muted'))
          if (this.panelWidth >= 300) {
            Row({ space: 8 }) {
              this.discardAction()
              Blank()
              this.keepAndContinue()
            }.width('100%')
          } else {
            Column({ space: 8 }) {
              Row() { Blank(); this.keepAndContinue() }.width('100%')
              Row() { this.discardAction() }.width('100%')
            }.width('100%')
          }
        }.width('92%').constraintSize({ maxWidth: 500 }).padding(20)
          .onAreaChange((_old: Area, area: Area) => this.panelWidth = Number(area.width))
          .alignItems(HorizontalAlign.Start).borderRadius(12)
          .backgroundColor($r('app.color.canvas'))
          .border({ width: 1, color: $r('app.color.hairline') })
      }
    }.width('100%').height('100%')
  }
}
