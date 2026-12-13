import { LengthMetrics } from '@kit.ArkUI';
import { WorkspaceBreakpoint } from '../AppConfig';

// ArkUI can place a sheet at the bottom even when center was requested in a short window.
export function useBottomSheet(breakpoint: WorkspaceBreakpoint, desktop: boolean,
  height: number = AppStorage.get<number>('windowHeightVp') ?? 0): boolean {
  return !desktop && (breakpoint === WorkspaceBreakpoint.COMPACT || (height > 0 && height < 600));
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

@Component
export struct AppSheetFrame {
  @Consume('workspaceBreakpoint') private breakpoint: WorkspaceBreakpoint;
  @StorageProp('desktopWindowChrome') private desktop: boolean = false;
  @StorageProp('windowHeightVp') private windowHeightVp: number = 0;
  @StorageProp('windowBottomAvoidPx') private windowBottomAvoidPx: number = 0;
  @StorageProp('softwareKeyboardVisible') private keyboardVisible: boolean = false;
  @Prop fillAvailableHeight: boolean = false;
  @BuilderParam content: () => void;

  private bottomPadding(): number {
    if (this.keyboardVisible || !useBottomSheet(this.breakpoint, this.desktop, this.windowHeightVp)) return 0;
    return this.getUIContext().px2vp(this.windowBottomAvoidPx);
  }

  build() {
    Column() {
      if (this.fillAvailableHeight) {
        Column() { this.content() }.width('100%').layoutWeight(1)
      } else {
        this.content()
      }
    }.width('100%').height(this.fillAvailableHeight ? '100%' : LayoutPolicy.wrapContent)
      .constraintSize({ maxHeight: this.fillAvailableHeight || this.windowHeightVp <= 0 ? '100%' : this.windowHeightVp * 0.9 })
      .padding({ bottom: this.bottomPadding() })
      .backgroundColor($r('app.color.canvas'))
  }
}
