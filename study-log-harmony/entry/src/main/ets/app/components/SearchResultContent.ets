import { WorkspaceBreakpoint, workspaceSansFamily } from '@study-log/arkui';
import { LogSearchResult as SearchResult } from '../../features/logs/LogModels';

export function searchResultLabel(result: SearchResult): string {
  return [result.date, result.heading || '', result.sourceOnly ? '仅源码' : '', result.matches[0] || result.headings?.[0] || '']
    .filter((text: string) => !!text).join('，');
}

@Component
export struct SearchResultContent {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @Prop date: string = '';
  @Prop heading: string = '';
  @Prop excerpt: string = '';
  @Prop showDate: boolean = true;
  @Prop sourceOnly: boolean = false;
  @Prop compact: boolean = false;

  build() {
    Column({ space: 4 }) {
      if (!this.compact && this.showDate && this.heading) {
        Text(this.date).fontSize(12).lineHeight(18).fontColor($r('app.color.muted'))
          .fontFamily(workspaceSansFamily(this.workspaceBreakpoint))
      }
      Row({ space: 8 }) {
        if (this.compact || !this.heading) {
          Text(this.date).fontSize(this.heading ? 12 : 14).lineHeight(22).fontWeight(this.heading ? 400 : 600)
            .fontFamily(workspaceSansFamily(this.workspaceBreakpoint))
            .fontColor(this.heading ? $r('app.color.muted') : $r('app.color.ink'))
            .visibility(this.showDate ? Visibility.Visible : Visibility.Hidden)
        }
        if (this.heading) {
          Text(this.heading).fontSize(14).lineHeight(22).fontWeight(600).fontColor($r('app.color.ink'))
            .fontFamily(workspaceSansFamily(this.workspaceBreakpoint)).textAlign(TextAlign.Start)
            .layoutWeight(1).maxLines(this.compact ? 1 : 2).textOverflow({ overflow: TextOverflow.Ellipsis })
        }
        if (this.sourceOnly) {
          Text('仅源码').fontSize(12).lineHeight(18).fontColor($r('app.color.primary'))
            .fontFamily(workspaceSansFamily(this.workspaceBreakpoint))
        }
      }.width('100%')
      if (this.excerpt && this.excerpt !== this.heading) {
        Text(this.excerpt).width('100%').fontSize(12).lineHeight(18).fontColor($r('app.color.muted'))
          .fontFamily(workspaceSansFamily(this.workspaceBreakpoint)).maxLines(this.compact ? 1 : 2)
          .textOverflow({ overflow: TextOverflow.Ellipsis }).textAlign(TextAlign.Start)
      }
    }.width('100%').alignItems(HorizontalAlign.Start)
  }
}
