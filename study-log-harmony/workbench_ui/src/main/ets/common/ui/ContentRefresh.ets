import { appFeedback } from './AppFeedback';

@Component
export struct ContentRefresh {
  @Prop refreshSupported: boolean = true;
  @Prop extendBottomSafeArea: boolean = false;
  @Prop refreshEnabled: boolean = true;
  @Prop feedbackScope: string = '';
  @Prop failureText: string = '刷新失败，已保留原内容，请下拉重试';
  @Prop refreshId: string = 'content_refresh';
  @BuilderParam content: () => void;
  onRefresh: () => Promise<void> = async () => {};
  @State private refreshing: boolean = false;
  @State private status: RefreshStatus = RefreshStatus.Inactive;
  private alive: boolean = true;
  private inFlight: boolean = false;

  aboutToAppear(): void { this.alive = true; }
  aboutToDisappear(): void { this.alive = false; }

  private async refresh(): Promise<void> {
    if (this.inFlight) return;
    if (!this.refreshSupported || !this.refreshEnabled) {
      this.refreshing = false;
      return;
    }
    this.inFlight = true;
    this.refreshing = true;
    const scope = this.feedbackScope || this.refreshId;
    try {
      await this.onRefresh();
      if (this.alive) appFeedback.dismissScope(scope);
    } catch (_) {
      if (this.alive) appFeedback.show(this.failureText, 'error', 3600, scope);
    } finally {
      this.inFlight = false;
      if (this.alive) this.refreshing = false;
    }
  }

  @Builder
  private indicator() {
    Row({ space: 8 }) {
      if (this.refreshing) {
        LoadingProgress().width(18).height(18).color($r('app.color.primary'))
      } else {
        SymbolGlyph($r('sys.symbol.arrow_down')).fontSize(18).fontColor([$r('app.color.muted')])
      }
      Text(this.refreshing ? '正在刷新…' : (this.status === RefreshStatus.OverDrag ? '松开刷新' : '下拉刷新'))
        .fontSize(12).fontColor($r('app.color.muted'))
    }.height(48).width('100%').justifyContent(FlexAlign.Center)
  }

  build() {
    if (this.refreshSupported) {
      Refresh({ refreshing: $$this.refreshing, builder: this.indicator }) {
        this.content()
      }
      .id(this.refreshId).width('100%').layoutWeight(1)
      .expandSafeArea([SafeAreaType.SYSTEM], this.extendBottomSafeArea ? [SafeAreaEdge.BOTTOM] : [])
      .pullToRefresh(this.refreshEnabled).pullDownRatio(this.refreshEnabled || this.refreshing ? 0.5 : 0)
      .refreshOffset(64)
      .maxPullDownDistance(this.refreshEnabled || this.refreshing ? 96 : 0)
      .onStateChange((status: RefreshStatus) => this.status = status)
      .onRefreshing(() => this.refresh())
    } else {
      this.content()
    }
  }
}
