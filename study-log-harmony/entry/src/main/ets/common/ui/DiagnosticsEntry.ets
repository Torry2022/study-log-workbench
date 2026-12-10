import { iconTint } from './IconTint';
import { InteractiveSurface, animateHover } from './InteractiveSurface';

@Component
export struct DiagnosticsEntry {
  onOpen: () => void = () => {};
  @State private hovered: boolean = false;
  build() {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 12 }) {
        Stack() {
          Image($r('app.media.tab_file_text_active')).width(20).height(20)
            .colorFilter(iconTint($r('app.color.primary')))
        }.width(36).height(36).backgroundColor($r('app.color.canvas')).borderRadius(8)
        Column({ space: 4 }) {
          Text('诊断日志').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
          Text('导出运行记录，协助排查问题').fontSize(12).lineHeight(18).fontColor($r('app.color.muted'))
        }.layoutWeight(1).alignItems(HorizontalAlign.Start)
        SymbolGlyph($r('sys.symbol.chevron_right')).fontSize(14).fontColor([$r('app.color.muted')])
      }.width('100%')
    }.width('100%').padding(16)
      .border({ width: 1, color: $r('app.color.hairline') })
      .borderRadius(12).clip(true)
      .attributeModifier(new InteractiveSurface($r('app.color.surface_soft'), this.hovered))
      .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hovered = hover))
      .accessibilityText('诊断日志').onClick(this.onOpen)
  }
}
