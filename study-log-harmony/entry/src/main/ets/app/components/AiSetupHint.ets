import { EmptyState, ToolbarAction } from '@study-log/arkui';
import { InstanceCapabilities } from '../../common/network/InstanceConfig';
import { aiSettingsAction } from '../AiSettingsSummary';

@Component
export struct AiSetupHint {
  @Consume('workspaceAiCapabilities') private capabilities: InstanceCapabilities | undefined;
  @Prop message: string = '';
  @Prop emptyQuestion: boolean = false;
  onOpen: () => void = () => {};

  @Builder
  private action() {
    if (aiSettingsAction(this.capabilities)) {
      ToolbarAction({ label: aiSettingsAction(this.capabilities), showIcon: false,
        controlHeight: this.emptyQuestion ? 40 : 36, onAction: this.onOpen })
        .id('ai_setup_action')
    }
  }

  build() {
    if (this.emptyQuestion) {
      Column({ space: 16 }) {
        EmptyState({ embedded: true, symbol: $r('sys.symbol.message'),
          title: this.capabilities?.authentication?.accounts ? '问答服务暂不可用' : '问答服务尚未配置',
          description: this.message })
        this.action()
      }.width('100%').height('100%').padding({ left: 24, right: 24 }).justifyContent(FlexAlign.Center)
    } else {
      Flex({ wrap: FlexWrap.Wrap, alignItems: ItemAlign.Center }) {
        Text(this.message).fontSize(13).lineHeight(21).fontColor($r('app.color.muted')).margin({ right: 8 })
        this.action()
      }.width('100%')
    }
  }
}
