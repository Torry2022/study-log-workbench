import { WorkspaceWindow } from '../app/WorkspaceWindow';
import { editorDrafts } from '../common/storage/EditorDraftStore';
import { diagnostics } from '../common/diagnostics/Diagnostics';
import { Configuration, ConfigurationConstant, UIAbility } from '@kit.AbilityKit';
import { ColorMetrics, window } from '@kit.ArkUI';
import { preferences } from '@kit.ArkData';
import { THEME_PREFERENCES } from '../common/AppConfig';

// Temporary device-acceptance setting; turn off before a public release.
const KEEP_SCREEN_ON_DURING_ACCEPTANCE = false;

export default class EntryAbility extends UIAbility {
  private mainWindow?: window.Window;
  private contentReady: boolean = false;
  private workspaceWindow?: WorkspaceWindow;
  private initialThemeReady: Promise<void> = Promise.resolve();
  private updateStartWindowBackground(mode?: ConfigurationConstant.ColorMode): void {
    // Keep these values aligned with the base/dark start_window_background resources.
    const color = mode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK ? 0xFF151412 : 0xFFFAF9F5;
    try {
      window.setStartWindowBackgroundColor('entry', 'EntryAbility', ColorMetrics.numeric(color)).catch(() => {});
    } catch (_) { /* The static start window resource remains available. */ }
  }

  private async initializeTheme(): Promise<void> {
    let value = 'system';
    try {
      const store = await preferences.getPreferences(this.context, { name: THEME_PREFERENCES });
      const saved = await store.get('theme', 'system') as string;
      if (saved === 'light' || saved === 'dark') value = saved;
    } catch (_) { /* Keep the system theme when local settings are unavailable. */ }
    AppStorage.setOrCreate('themePreference', value);
    const mode = value === 'light' ? ConfigurationConstant.ColorMode.COLOR_MODE_LIGHT :
      value === 'dark' ? ConfigurationConstant.ColorMode.COLOR_MODE_DARK :
        ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET;
    this.updateStartWindowBackground(mode === ConfigurationConstant.ColorMode.COLOR_MODE_NOT_SET ?
      this.context.config.colorMode : mode);
    try { this.context.getApplicationContext().setColorMode(mode); }
    catch (_) { /* Keep the current system mode if the window is closing. */ }
  }
  onCreate(): void {
    diagnostics.initialize(this.context.filesDir);
    try { editorDrafts.initialize(this.context); }
    catch (_) { /* Writes will report the storage error in the workspace. */ }
    this.publishSystemTheme(this.context.config.colorMode);
    this.initialThemeReady = this.initializeTheme();
  }

  onConfigurationUpdate(configuration: Configuration): void {
    this.publishSystemTheme(configuration.colorMode);
    this.workspaceWindow?.updateSystemBars(configuration.colorMode);
    this.updateStartWindowBackground(configuration.colorMode);
  }

  private publishSystemTheme(mode?: ConfigurationConstant.ColorMode): void {
    AppStorage.setOrCreate('systemTheme', mode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK ? 'dark' : 'light');
  }

  onWindowStageCreate(stage: window.WindowStage): void {
    this.mainWindow = stage.getMainWindowSync();
    if (KEEP_SCREEN_ON_DURING_ACCEPTANCE) this.mainWindow.setWindowKeepScreenOn(true);
    this.workspaceWindow?.dispose();
    this.workspaceWindow = new WorkspaceWindow(this.mainWindow);
    this.contentReady = false;
    const createdWindow = this.mainWindow;
    this.workspaceWindow?.updateSystemBars(this.context.config.colorMode);
    this.initialThemeReady.then(() => {
      if (this.mainWindow !== createdWindow) return;
      stage.loadContent('pages/Index', (error) => {
        if (this.mainWindow !== createdWindow || error.code) return;
        this.contentReady = true;
        this.observeWindow();
      });
    });
  }

  private observeWindow(): void {
    if (this.contentReady) this.workspaceWindow?.observe();
  }

  onForeground(): void {
    diagnostics.record('app.foreground');
    AppStorage.setOrCreate<boolean>('workspaceForeground', true);
    this.observeWindow();
  }

  onBackground(): void {
    editorDrafts.flush();
    diagnostics.record('app.background'); diagnostics.flush(); AppStorage.setOrCreate<boolean>('workspaceForeground', false); }

  onWindowStageDestroy(): void {
    editorDrafts.flush();
    diagnostics.record('app.stop'); diagnostics.flush();
    this.mainWindow = undefined;
    this.contentReady = false;
    this.workspaceWindow?.dispose();
    this.workspaceWindow = undefined;
  }
}
