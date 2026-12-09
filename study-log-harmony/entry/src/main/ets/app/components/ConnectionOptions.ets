import { InteractiveSurface, animateHover } from '../../common/ui/InteractiveSurface';

@Component
export struct ConnectionOptions {
  @Link localHttp: boolean;
  @Prop available: boolean = true;
  @Prop rowId: string = '';
  onChanged: () => void = () => {};
  @State private hovered: boolean = false;

  build() {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 10 }) {
        Stack() {
          if (this.localHttp) SymbolGlyph($r('sys.symbol.checkmark')).fontSize(12)
            .fontColor([$r('app.color.on_primary')])
        }.width(18).height(18).borderRadius(4)
          .border({ width: 1, color: this.localHttp ? $r('app.color.primary') : $r('app.color.muted') })
          .backgroundColor(this.localHttp ? $r('app.color.primary') : Color.Transparent).flexShrink(0)
          .margin({ top: 1 })
        Column({ space: 4 }) {
          Text('连接局域网 HTTP 服务').fontSize(14).lineHeight(20).fontColor($r('app.color.ink'))
            .width('100%').textAlign(TextAlign.Start)
          Text('开启后密码明文传输，仅用于可信局域网')
            .fontSize(12).lineHeight(18).fontColor($r('app.color.muted')).width('100%')
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      }.width('100%').alignItems(VerticalAlign.Top)
    }.id(this.rowId + '_http').width('100%').constraintSize({ minHeight: 44 })
      .padding(8).borderRadius(8)
      .attributeModifier(new InteractiveSurface(Color.Transparent, this.hovered))
      .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hovered = hover))
      .accessibilityText('连接局域网 HTTP 服务').accessibilitySelected(this.localHttp)
      .enabled(this.available).onClick(() => { this.localHttp = !this.localHttp; this.onChanged(); })
  }
}
