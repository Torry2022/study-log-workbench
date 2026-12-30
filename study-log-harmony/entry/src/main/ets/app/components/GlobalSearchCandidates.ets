import { FrameAction, InlineStatus, InteractiveSurface, animateHover } from '@study-log/arkui';
import { SearchResultContent, searchResultLabel } from './SearchResultContent';
import { SearchHistoryList } from './SearchHistoryList';
import { LogSearchResult as SearchResult } from '../../features/logs/LogSearchPanel';

@Component
export struct GlobalSearchCandidates {
  @Prop searchHistory: string[] = [];
  @Prop searchResults: SearchResult[] = [];
  @Prop resultOffset: number = 0;
  @Prop searchActiveIndex: number = -1;
  @Prop showHistory: boolean = false;
  @Prop searchLoading: boolean = false;
  @Prop searchError: string = '';
  @Prop candidatesHeight: number = 66;
  @State private hoveredSearchResult: number = -1;
  searchResultScroller: Scroller = new Scroller();
  onResultSelect: (result: SearchResult) => void = () => {};
  onHistorySelect: (query: string) => void = () => {};
  onHistoryRemove: (query: string) => void = () => {};
  onHistoryClear: () => void = () => {};
  onRetry: () => void = () => {};

  build() {
    Column() {
      if (this.showHistory) {
        SearchHistoryList({
          searchHistory: this.searchHistory, searchActiveIndex: this.searchActiveIndex,
          listHeight: this.candidatesHeight - 18, searchResultScroller: this.searchResultScroller,
          onSelect: this.onHistorySelect, onRemove: this.onHistoryRemove, onClear: this.onHistoryClear
        })
      } else if (this.searchLoading) {
        Row({ space: 8 }) {
          LoadingProgress().width(16).height(16).color($r('app.color.primary'))
          Text('正在搜索').fontSize(12).fontColor($r('app.color.muted'))
        }.width('100%').height(48).justifyContent(FlexAlign.Center)
      } else if (this.searchError) {
        InlineStatus({ text: this.searchError, compact: true, error: true, retry: true, onRetry: () => this.onRetry() })
      } else if (this.searchResults.length === 0) {
        Text('未找到匹配内容').width('100%').padding(14).fontSize(12)
          .fontColor($r('app.color.muted')).textAlign(TextAlign.Center)
      } else {
        List({ space: 6, scroller: this.searchResultScroller }) {
          ForEach(this.searchResults, (result: SearchResult, index: number) => {
            ListItem() {
              Button({ type: ButtonType.Normal, stateEffect: false }) {
                SearchResultContent({
                  date: result.date, showDate: index === 0 || this.searchResults[index - 1]?.date !== result.date,
                  heading: result.heading || '', sourceOnly: result.sourceOnly ?? false,
                  excerpt: result.matches[0] || result.headings?.[0] || '', compact: true
                })
              }
              .width('100%').height(64).padding({ left: 10, right: 10, top: 9, bottom: 9 })
              .attributeModifier(new InteractiveSurface(this.searchActiveIndex === index ?
                $r('app.color.primary_tint_strong') : $r('app.color.primary_tint'),
                this.hoveredSearchResult === index, this.searchActiveIndex === index))
              .border({ width: { left: 2, right: 1, top: 1, bottom: 1 }, color: {
                left: $r('app.color.primary'),
                right: this.searchActiveIndex === index ? $r('app.color.search_toggle_active_border') : Color.Transparent,
                top: this.searchActiveIndex === index ? $r('app.color.search_toggle_active_border') : Color.Transparent,
                bottom: this.searchActiveIndex === index ? $r('app.color.search_toggle_active_border') : Color.Transparent
              } }).borderRadius(8)
              .onHover((hover: boolean) => animateHover(this.getUIContext(), () => this.hoveredSearchResult = hover ? index : -1))
              .id(`global_search_result_${index}`).accessibilitySelected(this.searchActiveIndex === index)
              .accessibilityText(searchResultLabel(result)).onClick(() => this.onResultSelect(result))
            }
          }, (result: SearchResult, index: number) => `${result.date}:${result.sectionIndex ?? -2}:${index}`)
        }.width('100%').height(this.candidatesHeight - 18).scrollBar(BarState.Auto)
          .onAppear(() => {
            if (this.searchActiveIndex < 0) return;
            this.getUIContext().postFrameCallback(new FrameAction(() => {
              if (this.searchActiveIndex < 0) return;
              this.searchResultScroller.scrollTo({ xOffset: 0, yOffset: this.resultOffset, animation: false });
              this.searchResultScroller.scrollToIndex(this.searchActiveIndex, false, ScrollAlign.AUTO);
            }));
          })
      }
    }.width('100%')
  }
}
