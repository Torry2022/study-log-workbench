import { PlatformModel } from '../network/PlatformModelAccess';
import { PlatformAiController } from '../network/PlatformAiController';
import { ToolbarAction } from './ToolbarAction';
import { workspaceSansFamily } from './Typography';
import { WorkspaceBreakpoint } from '../AppConfig';
import { formatPlatformCredit } from './PlatformCredit';

@Component
export struct PlatformModelPicker {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @ObjectLink model: PlatformAiController;
  @Prop busy: boolean = false;
  build() {
    if (this.model.hosted) {
      Column({ space: 8 }) {
        Text('模型').fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.muted')).width('100%')
        Row({ space: 8 }) {
          Select(this.model.models.length ? this.model.models.map((model: PlatformModel): SelectOption => ({ value: model.name })) : [{ value: this.model.loading ? '正在读取' : '暂无可用模型' }])
            .selected(Math.max(0, this.model.models.findIndex((model: PlatformModel) => model.id === this.model.selected)))
            .value(this.model.models.find((model: PlatformModel) => model.id === this.model.selected)?.name || '选择模型')
            .layoutWeight(1).height(40).font({ size: 14, family: workspaceSansFamily(this.workspaceBreakpoint) }).fontColor($r('app.color.body'))
            .backgroundColor($r('app.color.surface_soft')).borderRadius(8).optionWidth(OptionWidthMode.FIT_TRIGGER)
            .optionFont({ size: 13, family: workspaceSansFamily(this.workspaceBreakpoint) }).optionFontColor($r('app.color.body')).optionBgColor($r('app.color.canvas'))
            .selectedOptionFont({ size: 13, weight: FontWeight.Medium, family: workspaceSansFamily(this.workspaceBreakpoint) })
            .selectedOptionFontColor($r('app.color.primary')).selectedOptionBgColor($r('app.color.primary_tint'))
            .menuBackgroundColor($r('app.color.canvas')).menuBackgroundBlurStyle(BlurStyle.NONE)
            .enabled(!this.busy && !this.model.loading && this.model.models.length > 0)
            .onSelect((index: number) => this.model.selected = this.model.models[index]?.id || '')
          ToolbarAction({ label: '刷新模型与额度', icon: $r('app.media.refresh_cw'), showLabel: false,
            available: !this.busy && !this.model.loading, controlHeight: 36, onAction: () => this.model.load() })
        }.width('100%')
        if (this.model.remaining >= 0) {
          Text('本月可用额度：' + formatPlatformCredit(this.model.remaining))
            .fontSize(12).fontColor($r('app.color.muted')).width('100%')
        }
        if (this.model.issue()) Text(this.model.issue()).fontSize(12).fontColor($r('app.color.muted')).width('100%')
        if (this.model.running) {
          ToolbarAction({ label: '取消操作', icon: $r('app.media.x'), showLabel: true, controlHeight: 36, onAction: () => this.model.cancel() })
        }
      }.width('100%').padding({ top: 8, bottom: 8 })
    }
  }
}
