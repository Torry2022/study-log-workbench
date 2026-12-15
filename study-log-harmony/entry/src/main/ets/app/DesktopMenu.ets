import { DesktopMenuEntry } from '@study-log/arkui';

// The page owns availability and execution; title menus only expose its existing commands.
export class DesktopLogCommands {
  entries: (menu: string) => DesktopMenuEntry[] = () => [];
  execute: (id: string) => void = () => {};
  handleKey: (event: KeyEvent) => boolean = () => false;
  closeMenu: () => boolean = () => false;
  closeOutline: () => boolean = () => false;
  editing: () => boolean = () => false;
  editorFocused: () => boolean = () => false;
  blocked: () => boolean = () => false;
  navigate: (offset: number) => void = () => {};
}
