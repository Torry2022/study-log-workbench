// Extend paint into system bars while foreground controls keep the window safe layout.
@Component
export struct SafeAreaBackground {
  @Prop color: ResourceColor = $r('app.color.canvas');
  @Prop edges: SafeAreaEdge[] = [SafeAreaEdge.TOP, SafeAreaEdge.BOTTOM];

  build() {
    Row().width('100%').height('100%').backgroundColor(this.color)
      .expandSafeArea([SafeAreaType.SYSTEM], this.edges)
      .hitTestBehavior(HitTestMode.None).accessibilityLevel('no-hide-descendants')
  }
}
