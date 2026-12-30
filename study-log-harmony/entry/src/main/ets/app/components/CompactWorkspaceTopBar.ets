import {
  AppSheetFrame, QuickSettingsPanel, QuickSettingsRow, WorkspaceBreakpoint, actionSheetOptions, useBottomSheet
} from '@study-log/arkui';
import { WorkspaceModuleState } from '../WorkspaceModuleState';
import { AppTopBar } from './WorkspaceNavigation';

@Component
export struct CompactWorkspaceTopBar {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @ObjectLink modules: WorkspaceModuleState;
  @Prop selectedModule: number = 0;
  @Prop slowLogLoad: boolean = false;
  @Prop desktopWindowChrome: boolean = false;
  @Prop themePreference: string = 'system';
  @Link compactSettingsOpen: boolean;
  onOpenNavigation: () => void = () => {};
  onOpenSearch: () => void = () => {};
  onSetTheme: (value: string) => void = () => {};
  onOpenSettings: (section: string) => void = () => {};
  onOpenHelp: () => void = () => {};

  private showTopBarDivider(): boolean {
    if ((this.selectedModule === 1)) return this.modules.notesScrolled;
    if ((this.selectedModule === 2)) return this.modules.favoritesScrolled;
    if ((this.selectedModule === 3)) return this.modules.qaScrolled;
    if ((this.selectedModule === 4)) return this.modules.statsScrolled;
    return false;
  }

  private openSection(section: string): void {
    this.compactSettingsOpen = false;
    this.onOpenSettings(section);
  }

  @Builder
  private workspaceShortcuts() {
    QuickSettingsRow({ label: '工作台连接', icon: $r('app.media.link_2'), actionId: 'quick_settings_records',
      onAction: () => this.openSection('records') })
    QuickSettingsRow({ label: 'AI 服务', icon: $r('app.media.sparkles'), actionId: 'quick_settings_ai',
      onAction: () => this.openSection('ai') })
  }

  @Builder
  private safeCompactAppSettingsPanel() {
    AppSheetFrame({ content: (): void => this.compactAppSettingsPanel() })
  }

  @Builder
  private compactAppSettingsPanel() {
    QuickSettingsPanel({
      showDragBar: useBottomSheet(this.workspaceBreakpoint, this.desktopWindowChrome),
      theme: this.themePreference, onTheme: (value: string) => this.onSetTheme(value),
      shortcuts: (): void => this.workspaceShortcuts(),
      onClose: () => this.compactSettingsOpen = false,
      onSettings: (section: string) => this.openSection(section),
      onHelp: () => { this.compactSettingsOpen = false; this.onOpenHelp(); }
    })
  }

  build() {
    AppTopBar({ title: (this.selectedModule === 1) ? '随记' : (this.selectedModule === 2) ? '收藏中心' :
      (this.selectedModule === 3) ? '知识问答' : (this.selectedModule === 4) ? '学习统计' : '学习日志',
      navigationLabel: (this.selectedModule === 1) ? '打开随记导航' : (this.selectedModule === 2) ? '打开收藏导航' :
        (this.selectedModule === 3) ? '打开问答历史' : (this.selectedModule === 4) ? '打开统计导航' : '打开日志导航',
      slowLogLoad: this.selectedModule === 0 && this.slowLogLoad,
      showSearch: this.selectedModule === 0 || (this.selectedModule === 3),
      showDivider: this.showTopBarDivider(),
      onOpenNavigation: () => this.onOpenNavigation(),
      onOpenSearch: () => this.onOpenSearch(),
      onOpenMore: () => this.compactSettingsOpen = true })
      .bindSheet($$this.compactSettingsOpen, this.safeCompactAppSettingsPanel(),
        actionSheetOptions(this.workspaceBreakpoint, this.desktopWindowChrome))
  }

}
