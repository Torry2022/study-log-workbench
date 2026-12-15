import { WorkspaceBreakpoint } from '../../common/AppConfig';
import { iconTint } from '../../common/ui/IconTint';
import { InteractiveSurface, animateHover } from '../../common/ui/InteractiveSurface';
import { SegmentIndicator } from '../../common/ui/SegmentIndicator';
import { ToolbarAction } from '../../common/ui/ToolbarAction';
import { workspaceSansFamily } from '../../common/ui/Typography';
import { ActionPanelHeader } from '../../common/ui/WorkspaceChrome';

@Component
export struct QuickSettingsRow {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @Prop icon: Resource = $r('app.media.info');
  @Prop label: string = '';
  @Prop actionId: string = '';
  @Prop destructive: boolean = false;
  @State private hovered: boolean = false;
  onAction: () => void = () => {};

  build() {
    Button({ type: ButtonType.Normal, stateEffect: false }) {
      Row({ space: 12 }) {
        Image(this.icon).width(18).height(18)
          .colorFilter(iconTint(this.destructive ? $r('app.color.error') : $r('app.color.muted')))
        Text(this.label).fontFamily(workspaceSansFamily(this.breakpoint)).fontSize(14)
          .fontColor(this.destructive ? $r('app.color.error') : $r('app.color.ink')).layoutWeight(1)
        if (!this.destructive) {
          SymbolGlyph($r('sys.symbol.chevron_right')).fontSize(13).fontColor([$r('app.color.muted')])
        }
      }.width('100%').constraintSize({ minHeight: 44 })
    }.width('100%').padding({ left: 6, right: 6 }).borderRadius(8)
      .id(this.actionId).accessibilityText(this.label)
      .attributeModifier(new InteractiveSurface(Color.Transparent, this.hovered))
      .onHover((value: boolean) => animateHover(this.getUIContext(), () => this.hovered = value))
      .onClick(() => this.onAction())
  }
}

@Component
export struct DesktopSettingsMenu {
  @Link open: boolean;
  onOpenSettings: () => void = () => {};
  onOpenAbout: () => void = () => {};

  @Builder
  private actions() {
    Column() {
      QuickSettingsRow({ icon: $r('app.media.sliders_horizontal'), label: '设置', actionId: 'desktop_open_settings',
        onAction: () => { this.open = false; this.onOpenSettings(); } })
      QuickSettingsRow({ icon: $r('app.media.info'), label: '版本与许可', actionId: 'desktop_open_about',
        onAction: () => { this.open = false; this.onOpenAbout(); } })
    }.width(176).padding(6)
  }

  build() {
    ToolbarAction({ label: '更多设置', icon: $r('app.media.more_horizontal'), showLabel: false,
      focusKey: 'desktop_settings_menu', active: this.open, onAction: () => this.open = !this.open })
      .id('desktop_settings_menu')
      .bindPopup(this.open, { builder: this.actions(), placement: Placement.BottomRight, enableArrow: false,
        popupColor: $r('app.color.canvas'), radius: 8,
        onStateChange: (event) => { if (!event.isVisible) this.open = false; } })
  }
}

@Component
export struct QuickSettingsPanel {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @Prop showDragBar: boolean = false;
  @Prop theme: string = 'system';
  @BuilderParam shortcuts: () => void = this.empty;
  @BuilderParam footer: () => void = this.empty;
  onTheme: (theme: string) => void = () => {};
  onClose: () => void = () => {};
  onSettings: (section: string) => void = () => {};
  onHelp: () => void = () => {};

  @Builder
  private empty() {}

  @Builder
  private themeChoice(value: string, label: string, symbol: Resource = $r('sys.symbol.sun_max')) {
    Button({ type: ButtonType.Normal }) {
      Row({ space: 5 }) {
        if (value === 'system') {
          Image(this.theme === value ? $r('app.media.theme_monitor_active') : $r('app.media.theme_monitor'))
            .width(16).height(16).objectFit(ImageFit.Contain)
        } else {
          SymbolGlyph(symbol).fontSize(16)
            .fontColor([this.theme === value ? $r('app.color.primary_active') : $r('app.color.muted')])
        }
        Text(label).fontFamily(workspaceSansFamily(this.breakpoint)).fontSize(13)
          .fontWeight(this.theme === value ? FontWeight.Medium : FontWeight.Regular)
          .fontColor(this.theme === value ? $r('app.color.primary_active') : $r('app.color.body'))
      }.justifyContent(FlexAlign.Center)
    }.layoutWeight(1).height(44).padding(0).backgroundColor(Color.Transparent).borderRadius(6)
      .id('quick_theme_' + value).accessibilityText(label).accessibilitySelected(this.theme === value)
      .onClick(() => this.onTheme(value))
  }

  build() {
    Flex({ direction: FlexDirection.Column, alignItems: ItemAlign.Center }) {
      ActionPanelHeader({ title: '应用设置', showDragBar: this.showDragBar, closeLabel: '关闭应用设置',
        onClose: () => this.onClose() }).flexShrink(0)
      Scroll() {
        Column() {
          Stack() {
            SegmentIndicator({ selected: this.theme === 'light' ? 1 : this.theme === 'dark' ? 2 : 0, count: 3 })
            Row() {
              this.themeChoice('system', '跟随系统')
              this.themeChoice('light', '日间', $r('sys.symbol.sun_max'))
              this.themeChoice('dark', '夜间', $r('sys.symbol.moon'))
            }.width('100%').padding({ left: 3, right: 3 })
          }.width('100%').height(44).borderRadius(8).backgroundColor($r('app.color.surface_soft'))
            .margin({ top: 10, bottom: 6 })
          this.shortcuts()
          QuickSettingsRow({ label: '外观与阅读', icon: $r('app.media.sliders_horizontal'),
            actionId: 'quick_settings_reading', onAction: () => this.onSettings('reading') })
          Divider().color($r('app.color.hairline')).margin({ top: 4, bottom: 4 })
          QuickSettingsRow({ label: '使用帮助', icon: $r('app.media.circle_help'),
            actionId: 'quick_open_help', onAction: () => this.onHelp() })
          QuickSettingsRow({ label: '关于', icon: $r('app.media.info'),
            actionId: 'quick_settings_about', onAction: () => this.onSettings('about') })
          this.footer()
        }.width('100%')
      }.id('quick_settings_scroll').width('100%').height(LayoutPolicy.wrapContent).flexShrink(1)
        .scrollBar(BarState.Auto).edgeEffect(EdgeEffect.None)
    }.width('100%').height(LayoutPolicy.wrapContent)
      .padding({ left: 16, right: 16, top: 8, bottom: 8 })
      .backgroundColor($r('app.color.canvas')).id('quick_settings_panel')
  }
}
