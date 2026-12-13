import { WorkspaceBreakpoint } from '../../common/AppConfig';
import { AppLogo } from '../../common/ui/AppLogo';
import { workspaceSansFamily, workspaceSerifFamily } from '../../common/ui/Typography';
import { LoginBackdrop } from './LoginBackdrop';

@Component
export struct LoginFrame {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @StorageProp('softwareKeyboardVisible') private keyboardVisible: boolean = false;
  @Prop showSettings: boolean = false;
  @Prop footerText: string = '';
  @BuilderParam settingsAction: () => void = this.emptyContent;
  @BuilderParam form: (wide: boolean) => void;
  formScroller: Scroller = new Scroller();
  onViewportChange: () => void = () => {};
  @State private viewportWidth: number = 0;
  @State private viewportHeight: number = 780;

  @Builder
  private emptyContent() {}

  private wideLayout(): boolean {
    return this.viewportWidth >= 840;
  }

  private welcomeHeight(): number {
    return Math.max(260, Math.min(320, this.viewportHeight * 0.34));
  }

  @Builder
  private identityContent(wide: boolean) {
    Column() {
      Row({ space: 14 }) {
        AppLogo({ iconSize: 52, cornerRadius: 11 }).id('login_app_icon')
        Text('学习日志').fontFamily(workspaceSansFamily(this.workspaceBreakpoint)).fontSize(18)
          .fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
        if (!wide && this.showSettings) {
          Blank().layoutWeight(1)
          this.settingsAction()
        }
      }.width('100%').alignItems(VerticalAlign.Center)
      if (wide) {
        Blank().layoutWeight(1)
      } else {
        Blank()
      }
      Column({ space: wide ? 22 : 14 }) {
        Text('学习日志\n工作台')
          .fontFamily(workspaceSerifFamily(this.workspaceBreakpoint))
          .fontSize(wide ? 58 : 38)
          .lineHeight(wide ? 60 : 39)
          .fontWeight(FontWeight.Regular)
          .fontColor($r('app.color.ink'))
        Text('记录每天的技术学习\n让日志易于检索、关联与回顾')
          .fontFamily(workspaceSansFamily(this.workspaceBreakpoint))
          .fontSize(wide ? 17 : 15)
          .lineHeight(wide ? 28 : 23)
          .fontColor($r('app.color.muted'))
      }
      .id('login_identity_statement')
      .padding({ bottom: wide ? 32 : 0 })
      .width('100%').alignItems(HorizontalAlign.Start)
      if (wide) {
        Blank().layoutWeight(1)
      }
    }
    .width('100%').height('100%')
    .padding({ left: wide ? 48 : 24, right: wide ? 48 : 24, top: wide ? 40 : 24, bottom: wide ? 56 : 25 })
  }

  @Builder
  private footer() {
    if (this.footerText && !this.keyboardVisible) {
      Text(this.footerText).id('login_footer').width('100%')
        .fontFamily(workspaceSansFamily(this.workspaceBreakpoint)).fontSize(11).fontWeight(FontWeight.Regular)
        .fontColor($r('app.color.muted_soft')).textAlign(TextAlign.Center)
        .margin({ bottom: this.wideLayout() ? 4 : 16 })
    }
  }

  build() {
    Stack({ alignContent: Alignment.TopStart }) {
      // The scroll viewport clips the form only. The texture has its own system-edge bounds.
      Stack() {
        LoginBackdrop({ wide: this.wideLayout() })
      }.width(this.wideLayout() ? '55%' : '100%')
        .height(this.wideLayout() ? '100%' : this.welcomeHeight())
        .id('login_welcome_backdrop').hitTestBehavior(HitTestMode.None)
      Row() {
        if (this.wideLayout()) {
          Stack() { this.identityContent(true) }.width('55%').height('100%').clip(true)
        }
        Column() {
          if (this.wideLayout() && this.showSettings) {
            Row() { this.settingsAction() }.width('100%').justifyContent(FlexAlign.End)
              .padding({ top: 24, right: 32 })
          }
          Scroll(this.formScroller) {
            Column() {
              Column() {
                if (!this.wideLayout()) {
                  Stack() { this.identityContent(false) }.width('100%').height(this.welcomeHeight())
                }
                Column() {
                  Column() { this.form(this.wideLayout()) }.width('100%').constraintSize({ maxWidth: 460 })
                    .padding({ left: this.wideLayout() ? 32 : 24, right: this.wideLayout() ? 32 : 24, top: 24, bottom: 24 })
                }.width('100%').backgroundColor($r('app.color.canvas'))
              }.width('100%').flexShrink(0)
              if (!this.wideLayout()) this.footer()
            }.width('100%').constraintSize({ minHeight: '100%' })
              .justifyContent(this.wideLayout() ? FlexAlign.Center : FlexAlign.SpaceBetween)
          }.id('login_scroll').layoutWeight(1).width('100%').scrollBar(BarState.Auto)
            .align(Alignment.Top).onAreaChange(() => this.onViewportChange())
          if (this.wideLayout()) this.footer()
        }.layoutWeight(1).height('100%')
      }.width('100%').height('100%')
    }.id('login_surface').width('100%').height('100%').onAreaChange((_old: Area, area: Area) => {
      this.viewportWidth = Number(area.width);
      this.viewportHeight = Number(area.height);
      this.onViewportChange();
    })
  }
}
