import { SegmentIndicator } from './SegmentIndicator';

export const COMPARISON_SPLIT_WIDTH: number = 760;

@Component
export struct ComparisonTabs {
  @Prop first: string;
  @Prop second: string;
  @Prop firstId: string;
  @Prop secondId: string;
  @Prop selected: number;
  onChoose: (index: number) => void = () => {};

  @Builder
  private option(index: number) {
    Button(index === 0 ? this.first : this.second, { type: ButtonType.Normal })
      .layoutWeight(1).height(38).fontSize(13).fontWeight(FontWeight.Medium)
      .fontColor(this.selected === index ? $r('app.color.ink') : $r('app.color.muted'))
      .backgroundColor(Color.Transparent).borderRadius(6)
      .id(index === 0 ? this.firstId : this.secondId)
      .onClick(() => this.onChoose(index))
  }

  build() {
    Stack() {
      SegmentIndicator({ selected: this.selected, inset: 2 })
      Row() {
        this.option(0)
        this.option(1)
      }.width('100%').padding(2)
    }.width('100%').height(44)
      .backgroundColor($r('app.color.surface_soft'))
      .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
  }
}
