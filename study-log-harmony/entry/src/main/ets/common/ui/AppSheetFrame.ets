import { LengthMetrics } from '@kit.ArkUI';
import { WorkspaceBreakpoint } from '../AppConfig';

export function useBottomSheet(breakpoint: WorkspaceBreakpoint, desktop: boolean): boolean {
  return !desktop && breakpoint === WorkspaceBreakpoint.COMPACT;
}

export function actionSheetOptions(breakpoint: WorkspaceBreakpoint, desktop: boolean,
  onDisappear?: () => void): SheetOptions {
  return {
    preferType: useBottomSheet(breakpoint, desktop) ? SheetType.BOTTOM : SheetType.CENTER,
    height: SheetSize.FIT_CONTENT, dragBar: false, showClose: false,
    maskColor: $r('app.color.scrim'), radius: LengthMetrics.vp(12), onDisappear: onDisappear
  };
}

export function linkSheetOptions(breakpoint: WorkspaceBreakpoint, desktop: boolean,
  onDisappear?: () => void): SheetOptions {
  const bottom = useBottomSheet(breakpoint, desktop);
  return {
    preferType: bottom ? SheetType.BOTTOM : SheetType.CENTER,
    width: bottom ? '100%' : 780, height: bottom ? SheetSize.LARGE : 620,
    dragBar: false, showClose: false, backgroundColor: Color.Transparent,
    keyboardAvoidMode: SheetKeyboardAvoidMode.RESIZE_ONLY, maskColor: $r('app.color.scrim'),
    radius: { topLeft: 12, topRight: 12, bottomLeft: bottom ? 0 : 12, bottomRight: bottom ? 0 : 12 },
    onDisappear: onDisappear
  };
}

// The native bottom sheet reaches the navigation indicator. The keyboard already covers it.
@Component
export struct AppSheetFrame {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @StorageProp('desktopWindowChrome') private desktop: boolean = false;
  @StorageProp('windowBottomAvoidPx') private windowBottomAvoidPx: number = 0;
  @StorageProp('softwareKeyboardVisible') private keyboardVisible: boolean = false;
  @Prop fillAvailableHeight: boolean = false;
  @BuilderParam content: () => void;

  build() {
    Column() {
      if (this.fillAvailableHeight) {
        Column() { this.content() }.width('100%').layoutWeight(1)
      } else {
        this.content()
      }
    }.width('100%').height(this.fillAvailableHeight ? '100%' : undefined)
      .padding({ bottom: useBottomSheet(this.breakpoint, this.desktop) && !this.keyboardVisible ?
        this.getUIContext().px2vp(this.windowBottomAvoidPx) : 0 })
      .backgroundColor($r('app.color.canvas'))
  }
}
