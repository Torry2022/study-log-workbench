import {
  BottomScrollArea, FormKeyboardContext, InteractiveSurface, SearchPageHeader, SegmentIndicator,
  ToolbarAction, animateHover, iconTint
} from '@study-log/arkui';
import { AiSetupHint } from '../../../app/components/AiSetupHint';
import { PlatformModelPicker } from '../../../common/ui/PlatformModelPicker';
import { PlatformAiController } from '../../../common/network/PlatformAiController';
import { KeyCode } from '@kit.InputKit';
import { GenerationPreset } from '../LogAiController';

@Component
export struct LogAiPanel {
  @ObjectLink platform: PlatformAiController;
  @Link mode: string;
  @Prop instruction: string = '';
  @Prop material: string = '';
  @Prop output: string = '';
  @Prop presets: GenerationPreset[] = [];
  @Prop presetId: string = 'legacy';
  @Prop presetsLoading: boolean = false;
  @Prop presetError: string = '';
  onPreset: (id: string) => void = () => {};
  onReloadPresets: () => void = () => {};
  onInstruction: (value: string) => void = () => {};
  onMaterial: (value: string) => void = () => {};
  onOutput: (value: string) => void = () => {};
  @Prop busy: boolean = false;
  @Prop importing: boolean = false;
  @Prop ready: boolean = false;
  @Prop generateConfigured: boolean = false;
  @Prop highlightConfigured: boolean = false;
  @Prop canHighlight: boolean = false;
  @Prop canApply: boolean = false;
  @Prop message: string = '';
  @Prop desktop: boolean = false;
  @State private panelWidth: number = 380;
  @State private hovered: string = '';
  @State private instructionHasText: boolean = false;
  @State private materialHasText: boolean = false;
  onClose: () => void = () => {};
  onOpenAiSettings: () => void = () => {};
  onImport: () => void = () => {};
  onGenerate: () => void = () => {};
  onHighlight: () => void = () => {};
  onApply: () => void = () => {};

  private formScroller: Scroller = new Scroller();
  private formKeyboard: FormKeyboardContext = new FormKeyboardContext(this.formScroller, 'log_ai_scroll');

  aboutToAppear(): void {
    this.instructionHasText = !!this.instruction.trim();
    this.materialHasText = !!this.material.trim();
  }

  private requestGeneration(): void {
    if (!this.output.trim()) { this.onGenerate(); return; }
    AlertDialog.show({ title: '重新生成草稿？',
      message: '生成成功后会替换当前草稿及你的修改。生成失败时会保留原稿。',
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: { value: '重新生成', action: () => this.onGenerate() } });
  }

  @Builder
  private tab(mode: string, label: string, icon: Resource) {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 6 }) {
        if (!this.desktop || this.panelWidth >= 260) {
          Image(icon).width(15).height(15).colorFilter(iconTint(
            this.mode === mode ? $r('app.color.primary') : $r('app.color.muted')))
        }
        Text(label).fontSize(13).fontWeight(FontWeight.Medium)
          .fontColor(this.mode === mode ? $r('app.color.ink') : $r('app.color.muted'))
      }
    }.layoutWeight(1).height(38).padding(0).borderRadius(6).clip(true)
      .attributeModifier(new InteractiveSurface(Color.Transparent, this.hovered === mode, this.mode === mode))
      .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hovered = hover ? mode : ''))
      .onClick(() => this.mode = mode).id(`log_ai_tab_${mode}`)
  }

  @Builder
  private label(value: string) {
    Text(value).fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.muted')).width('100%')
  }

  @Builder
  private action(label: () => string, icon: Resource, enabled: () => boolean, action: () => void, primary: boolean = true) {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 8 }) {
        Image(icon).width(15).height(15).colorFilter(iconTint(primary ? $r('app.color.on_primary') : $r('app.color.body')))
        Text(label()).fontSize(14).fontWeight(FontWeight.Medium)
          .fontColor(primary ? $r('app.color.on_primary') : $r('app.color.body'))
      }
    }.width('100%').height(40).padding(0)
      .backgroundColor(primary ? $r('app.color.primary') : $r('app.color.surface_soft'))
      .border({ width: primary ? 0 : 1, color: $r('app.color.hairline') })
      .borderRadius(8).clip(true)
      .enabled(enabled()).onClick(action)
  }

  build() {
    Column() {
      if (!this.desktop) {
        SearchPageHeader({ title: '日志 AI 工具', backLabel: '返回日志', onBack: this.onClose })
      }
      Row({ space: 8 }) {
        Stack() {
          SegmentIndicator({ selected: this.mode === 'generate' ? 0 : 1, inset: 2 })
          Row() {
            this.tab('generate', 'AI生成', $r('app.media.wand_sparkles'))
            this.tab('highlight', '重点标注', $r('app.media.edit_3'))
          }.width('100%').height('100%').padding(2)
        }.layoutWeight(1).height(42).backgroundColor($r('app.color.surface_soft'))
          .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8).clip(true)
        if (this.desktop) {
          ToolbarAction({ label: '收起右侧栏', showLabel: false,
            useSymbol: true, symbol: $r('sys.symbol.chevron_forward'),
            segmented: true, controlHeight: 42, iconWidth: 38, onAction: this.onClose }).id('log_ai_close_button')
        }
      }.width('100%').height(this.desktop ? 64 : undefined)
        .padding({ left: 14, right: 14, top: this.desktop ? 0 : 14, bottom: this.desktop ? 0 : 14 })
        .alignItems(VerticalAlign.Center).id('log_ai_header')
        .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
      Scroll(this.formScroller) {
        Column({ space: 12 }) {
          PlatformModelPicker({ model: this.platform, busy: this.busy })
          if (this.mode === 'generate') {
            Row({ space: 8 }) {
              Text('生成方案').layoutWeight(1).fontSize(13).fontColor($r('app.color.muted'))
              ToolbarAction({ label: this.presetsLoading ? '读取中' : '刷新方案', icon: $r('app.media.refresh_cw'),
                controlHeight: 30, available: !this.presetsLoading && !this.busy,
                onAction: this.onReloadPresets })
            }.width('100%')
            if (this.presets.length > 0) {
              Select(this.presets.map((item: GenerationPreset): SelectOption => ({ value: item.name })))
                .selected(this.presets.findIndex((item: GenerationPreset) => item.id === this.presetId))
                .value(this.presets.find((item: GenerationPreset) => item.id === this.presetId)?.name || '现有默认方案')
                .width('100%').height(40).font({ size: 14 }).fontColor($r('app.color.body'))
                .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
                .optionWidth(OptionWidthMode.FIT_TRIGGER)
                .optionFont({ size: 13 }).optionFontColor($r('app.color.body'))
                .optionBgColor($r('app.color.canvas'))
                .selectedOptionFont({ size: 13, weight: FontWeight.Medium })
                .selectedOptionFontColor($r('app.color.primary'))
                .selectedOptionBgColor($r('app.color.primary_tint'))
                .menuBackgroundColor($r('app.color.canvas')).menuBackgroundBlurStyle(BlurStyle.NONE)
                .enabled(!this.busy && !this.presetsLoading)
                .onSelect((index: number) => this.onPreset(this.presets[index].id)).id('log_ai_preset')
            } else {
              Text(this.presetsLoading ? '正在读取生成方案…' : '现有默认方案')
                .fontSize(13).fontColor($r('app.color.muted')).width('100%')
            }
            if (this.presetError) {
              Text(this.presetError).fontSize(12).fontColor($r('app.color.muted')).width('100%')
            }
            this.label('补充要求')
            TextArea({ text: this.instruction, placeholder: '例如：简写、突出项目实践、保留术语' })
              .width('100%').height(64).padding({ left: 12, right: 12, top: 10, bottom: 10 })
              .fontSize(14).lineHeight(21).fontColor($r('app.color.body')).placeholderColor($r('app.color.muted'))
              .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
              .border({ width: 1, color: $r('app.color.hairline') })
              .onChange((value: string) => {
                this.instructionHasText = !!value.trim();
                this.onInstruction(value);
              }).id('log_ai_instruction')
            Row({ space: 8 }) {
              Text('学习材料').layoutWeight(1).fontSize(13).fontWeight(FontWeight.Medium).fontColor($r('app.color.muted'))
              ToolbarAction({ label: this.importing ? '导入中' : '导入文件', icon: $r('app.media.upload'), iconSize: 14,
                controlHeight: 30, available: !this.importing && !this.busy, onAction: this.onImport }).id('log_ai_import')
            }.width('100%')
            Column({ space: 12 }) {
            TextArea({ text: this.material, placeholder: '粘贴笔记、代码片段、课程内容或项目进展' })
              .width('100%').height(210).padding(12).fontFamily('JetBrains Mono')
              .fontSize(13).lineHeight(21).fontColor($r('app.color.body')).placeholderColor($r('app.color.muted'))
              .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
              .border({ width: 1, color: $r('app.color.hairline') })
              .onChange((value: string) => {
                this.materialHasText = !!value.trim();
                this.onMaterial(value);
              }).id('log_ai_material')
              .onFocus(() => this.formKeyboard.focus(this.getUIContext(), 'log_ai_material', 'log_ai_generate_context'))
              .onBlur(() => this.formKeyboard.blur('log_ai_material'))
            this.action(() => this.busy ? '生成中' : '生成日志草稿', $r('app.media.wand_sparkles'),
              () => !this.platform.issue() && this.ready && this.generateConfigured && !this.busy && !this.importing && !this.presetsLoading && !this.presetError &&
              (this.materialHasText || this.instructionHasText || !!this.material.trim() || !!this.instruction.trim()),
              () => this.requestGeneration())
            if (this.message) {
              Text(this.message).fontSize(12).lineHeight(19).fontColor($r('app.color.muted')).width('100%')
            }
            if (!this.generateConfigured) {
              AiSetupHint({ message: this.platform.hosted ? '暂时无法生成日志，请联系管理员。' : '配置 AI 服务后即可生成日志。',
                onOpen: this.onOpenAiSettings })
            }
            }.width('100%').id('log_ai_generate_context').onAreaChange(() => this.formKeyboard.reveal(this.getUIContext()))
            this.label('生成草稿')
            TextArea({ text: this.output, placeholder: this.busy ? '正在生成，请稍候…' : '生成的草稿将在这里显示' })
              .width('100%').height(260).padding(12).fontFamily('JetBrains Mono')
              .fontSize(13).lineHeight(21).fontColor($r('app.color.body')).placeholderColor($r('app.color.muted'))
              .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
              .border({ width: 1, color: $r('app.color.hairline') }).enabled(!this.busy && this.ready)
              .onChange((value: string) => this.onOutput(value))
              .id('log_ai_output')
          } else {
            Column({ space: 8 }) {
              Text('为当前日志标注重点').fontSize(18).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
              Text('为日志中的关键概念和结论添加加粗标记')
                .fontSize(13).lineHeight(21).fontColor($r('app.color.muted'))
            }.width('100%').padding(14).alignItems(HorizontalAlign.Start)
              .backgroundColor($r('app.color.surface_soft')).borderRadius(8)
              .border({ width: 1, color: $r('app.color.hairline') })
            this.action(() => this.busy ? '标注中' : '标注重点', $r('app.media.edit_3'),
              () => !this.platform.issue() && this.ready && this.highlightConfigured && !this.busy && this.canHighlight, this.onHighlight)
            if (!this.highlightConfigured) {
              AiSetupHint({ message: this.platform.hosted ? '暂时无法标注重点，请联系管理员。' : '配置 AI 服务后即可标注重点。',
                onOpen: this.onOpenAiSettings })
            }
            Text('核对标注差异后应用到编辑草稿，点击保存写入日志')
              .width('100%').fontSize(12).lineHeight(19).fontColor($r('app.color.muted'))
          }
          if (this.message && this.mode !== 'generate') {
            Text(this.message).fontSize(12).lineHeight(19).fontColor($r('app.color.muted')).width('100%')
          }
        }.width('100%').padding(16).alignItems(HorizontalAlign.Start)
      }.width('100%').layoutWeight(1).scrollBar(BarState.Auto).align(Alignment.TopStart).id('log_ai_scroll').attributeModifier(new BottomScrollArea()).onAreaChange(() => this.formKeyboard.reveal(this.getUIContext()))
      if (this.mode === 'generate') {
        Column() {
          Button({ type: ButtonType.Normal }) {
            Row({ space: 8 }) {
              Image($r('app.media.check')).width(15).height(15)
                .colorFilter(iconTint($r('app.color.body')))
              Text('追加到编辑器').fontSize(14).fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.body'))
            }
          }.width('100%').height(40).padding(0)
            .backgroundColor($r('app.color.surface_soft'))
            .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8).clip(true)
            .id('log_ai_apply')
            .enabled(!this.busy && this.ready && this.canApply).onClick(this.onApply)
        }.width('100%').padding({ left: 16, right: 16, top: 12, bottom: 16 })
      }
    }.width('100%').height('100%').backgroundColor($r('app.color.canvas'))
      .onAreaChange((_oldArea, area) => this.panelWidth = Number(area.width))
      .onKeyEvent((event: KeyEvent) => {
        if (event.type === KeyType.Down && event.keyCode === KeyCode.KEYCODE_ESCAPE) {
          event.stopPropagation(); this.onClose();
        }
      })
  }
}
