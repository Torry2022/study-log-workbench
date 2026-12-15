import { ConfigurationConstant } from '@kit.AbilityKit';
import { window } from '@kit.ArkUI';
import { deviceInfo } from '@kit.BasicServicesKit';
import { DESKTOP_TITLE_HEIGHT } from '../common/AppConfig';
import { DesktopWindow } from './DesktopMenu';

// One observer set per window. Normal page content already receives ArkUI's safe bounds.
export class WorkspaceWindow {
  private main?: window.Window;
  private keyboardObserved: boolean = false;
  private areaObserved: boolean = false;
  private sizeObserved: boolean = false;
  private modeObserved: boolean = false;
  private decorHeight: number = 0;
  private keyboardHeight: number = 0;

  constructor(main: window.Window) {
    this.main = main;
    this.reset();
  }

  private reset(): void {
    AppStorage.setOrCreate('windowHeightVp', 0);
    AppStorage.setOrCreate('windowBottomAvoidPx', 0);
    AppStorage.setOrCreate('softwareKeyboardVisible', false);
    AppStorage.setOrCreate('softwareKeyboardHeightPx', 0);
    AppStorage.setOrCreate('softwareKeyboardTopPx', 0);
  }

  updateSystemBars(mode?: ConfigurationConstant.ColorMode): void {
    if (!this.main || deviceInfo.deviceType === '2in1') return;
    const dark = mode === ConfigurationConstant.ColorMode.COLOR_MODE_DARK;
    const content = dark ? '#F5F0E8' : '#141413';
    try {
      this.main.setWindowSystemBarProperties({
        statusBarColor: '#00000000', statusBarContentColor: content,
        navigationBarColor: '#00000000', navigationBarContentColor: content,
        isStatusBarLightIcon: dark, isNavigationBarLightIcon: dark
      }).catch(() => {});
    } catch (_) { /* The window may be closing during a theme change. */ }
  }

  private updateKeyboardTop(): void {
    if (!this.main) return;
    let top = 0;
    try {
      if (this.keyboardHeight > 0) top = this.main.getWindowProperties().windowRect.height - this.keyboardHeight;
    } catch (_) { /* A queued keyboard event can outlive its window. */ }
    AppStorage.setOrCreate('softwareKeyboardTopPx', Math.max(0, top));
  }

  private keyboardChanged = (height: number): void => {
    if (!this.main) return;
    this.keyboardHeight = Math.max(0, height);
    this.updateKeyboardTop();
    AppStorage.setOrCreate('softwareKeyboardHeightPx', this.keyboardHeight);
    AppStorage.setOrCreate('softwareKeyboardVisible', this.keyboardHeight > 0);
  };

  private geometryChanged = (): void => {
    if (!this.main) return;
    try {
      const system = this.main.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
      const navigation = this.main.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
      AppStorage.setOrCreate('windowBottomAvoidPx', Math.max(system.bottomRect.height, navigation.bottomRect.height));
      const height = this.main.getWindowProperties().windowRect.height;
      AppStorage.setOrCreate('windowHeightVp', this.main.getUIContext().px2vp(height));
    } catch (_) { /* Retry on the next window change or foreground event. */ }
    this.updateKeyboardTop();
  };

  private restoreDecor(main: window.Window): void {
    try {
      main.setWindowDecorVisible(true);
      main.setWindowTitleMoveEnabled(true);
      if (this.decorHeight > 0) main.setWindowDecorHeight(this.decorHeight);
    } catch (_) { /* The system may already have removed its floating window. */ }
  }

  private modeChanged = (desktop: boolean): void => {
    const main = this.main;
    if (!main) return;
    const active = DesktopWindow.mainWindow === main;
    if (active === desktop) return;
    if (desktop) {
      try {
        this.decorHeight = main.getWindowDecorHeight();
        main.setWindowDecorHeight(DESKTOP_TITLE_HEIGHT);
        main.setWindowTitleMoveEnabled(false);
        main.setWindowDecorVisible(false);
      } catch (_) {
        this.restoreDecor(main);
        return;
      }
    } else {
      this.restoreDecor(main);
    }
    DesktopWindow.mainWindow = desktop ? main : undefined;
    AppStorage.setOrCreate('desktopWindowChrome', desktop);
  };

  private observeWindowMode(main: window.Window): void {
    if (deviceInfo.deviceType === '2in1') {
      this.modeChanged(true);
      return;
    }
    // A tablet keeps its device type when the user enters or leaves desktop mode.
    if (deviceInfo.deviceType !== 'tablet') return;
    if (!this.modeObserved) {
      try {
        main.on('freeWindowModeChange', this.modeChanged);
        this.modeObserved = true;
      } catch (_) { /* Still check the current window on foreground. */ }
    }
    try { this.modeChanged(main.isInFreeWindowMode()); }
    catch (_) { /* Keep the current title bar until the mode is available. */ }
  }

  // Register only after UIContent is ready. Retry failed registrations independently.
  observe(): void {
    if (!this.main) return;
    if (!this.keyboardObserved) {
      try {
        this.main.on('keyboardHeightChange', this.keyboardChanged);
        this.keyboardObserved = true;
      } catch (_) { console.warn('Keyboard observer is waiting for the main window.'); }
    }
    if (!this.areaObserved) {
      try {
        this.main.on('avoidAreaChange', this.geometryChanged);
        this.areaObserved = true;
      } catch (_) { console.warn('Avoid-area observer is waiting for the main window.'); }
    }
    if (!this.sizeObserved) {
      try {
        this.main.on('windowSizeChange', this.geometryChanged);
        this.sizeObserved = true;
      } catch (_) { console.warn('Size observer is waiting for the main window.'); }
    }
    this.observeWindowMode(this.main);
    this.geometryChanged();
  }

  dispose(): void {
    const closing = this.main;
    if (!closing) return;
    this.main = undefined;
    if (DesktopWindow.mainWindow === closing) {
      DesktopWindow.mainWindow = undefined;
      AppStorage.setOrCreate('desktopWindowChrome', false);
    }
    try {
      if (this.modeObserved) closing.off('freeWindowModeChange', this.modeChanged);
    } catch (_) { /* Keep releasing the remaining observers. */ }
    try {
      if (this.keyboardObserved) closing.off('keyboardHeightChange', this.keyboardChanged);
    } catch (_) { /* Keep releasing the other listeners if the window is already gone. */ }
    try {
      if (this.areaObserved) closing.off('avoidAreaChange', this.geometryChanged);
    } catch (_) { /* The window may already be gone. */ }
    try {
      if (this.sizeObserved) closing.off('windowSizeChange', this.geometryChanged);
    } catch (_) { /* Always clear the published values. */ }
    this.reset();
  }
}
