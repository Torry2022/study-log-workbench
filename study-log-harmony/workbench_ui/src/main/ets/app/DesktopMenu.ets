import { window } from '@kit.ArkUI';

export class DesktopWindow {
  static mainWindow: window.Window | undefined = undefined;
}

export class DesktopMenuEntry {
  id: string;
  label: string;
  enabled: boolean;
  checked: boolean;
  shortcut: string;

  constructor(id: string, label: string, enabled: boolean = true, checked: boolean = false, shortcut: string = '') {
    this.id = id;
    this.label = label;
    this.enabled = enabled;
    this.checked = checked;
    this.shortcut = shortcut;
  }
}
