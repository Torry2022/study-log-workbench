// Only this layer can lay out decorative content behind the window's system bars.
// Its host and interactive siblings keep ArkUI's safe measurements.
@Component
export struct SafeAreaBackground {
  @StorageProp('desktopWindowChrome') private desktopWindowChrome: boolean = false;
  @Prop color: ResourceColor = $r('app.color.canvas');
  @Prop topOnly: boolean = false;
  @BuilderParam content: () => void = this.emptyContent;

  @Builder
  private emptyContent() {}

  build() {
    Stack({ alignContent: Alignment.TopStart }) { this.content() }
      .width('100%').height(LayoutPolicy.matchParent)
      .ignoreLayoutSafeArea([LayoutSafeAreaType.SYSTEM], this.desktopWindowChrome ? [] :
        [this.topOnly ? LayoutSafeAreaEdge.TOP : LayoutSafeAreaEdge.VERTICAL])
      .backgroundColor(this.color)
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
  }
}

// A scrolling surface may paint underneath the gesture indicator as it moves.
// Fixed controls and the final scroll position still use the safe viewport.
export class BottomScrollArea implements AttributeModifier<ListAttribute | ScrollAttribute> {
  applyNormalAttribute(view: ListAttribute | ScrollAttribute): void {
    view.clipContent(ContentClipMode.SAFE_AREA);
    view.expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.BOTTOM]);
  }
}

// Extend the painted panel behind scrolling content without moving its controls.
export class BottomPanelArea implements AttributeModifier<CommonAttribute> {
  applyNormalAttribute(panel: CommonAttribute): void {
    panel.expandSafeArea([SafeAreaType.SYSTEM], [SafeAreaEdge.BOTTOM]);
  }
}
