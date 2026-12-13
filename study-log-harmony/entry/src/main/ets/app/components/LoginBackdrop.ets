import { SafeAreaBackground } from '../../common/ui/SafeAreaBackground';
import { FrameAction } from '../../common/ui/FrameAction';

@Component
export struct LoginBackdrop {
  @Prop wide: boolean = false;
  @State private textureOffset: number = 0;
  private visible: boolean = false;

  aboutToAppear(): void {
    this.visible = true;
    this.getUIContext().postFrameCallback(new FrameAction(() => {
      if (this.visible) {
        this.getUIContext().animateTo({ duration: 12000, curve: Curve.Linear, iterations: -1 }, () => this.textureOffset = 200);
      }
    }));
  }

  aboutToDisappear(): void { this.visible = false; }

  @Builder
  private texture() {
    Stack({ alignContent: Alignment.TopStart }) {
      Row() {}
        .width('300%')
        .height('400%')
        .backgroundImage($r('app.media.login_belt_falling'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })
        .translate({ x: -this.textureOffset - 200, y: -this.textureOffset - 200 })

      Row() {}
        .width('300%')
        .height('400%')
        .backgroundImage($r('app.media.login_belt_rising'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })
        .translate({ x: this.textureOffset - 300, y: -this.textureOffset - 100 })

      Row() {}
        .width('100%')
        .height('100%')
        .backgroundImage($r('app.media.login_knowledge_texture'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })

      Row() {}
        .width('100%')
        .height('100%')
        .backgroundImage($r('app.media.login_knowledge_nodes'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })
        .backgroundImagePosition({ x: -100, y: -100 })

      Row() {}
        .width('300%')
        .height('400%')
        .backgroundImage($r('app.media.login_markdown_marker'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })
        .translate({ x: -this.textureOffset - 200, y: -this.textureOffset - 200 })

      Row() {}
        .width('300%')
        .height('400%')
        .backgroundImage($r('app.media.login_markdown_marker'), ImageRepeat.XY)
        .backgroundImageSize({ width: 200, height: 200 })
        .translate({ x: this.textureOffset - 300, y: -this.textureOffset - 100 })
    }
    .width('100%')
    .height('100%')
    .clip(true)
    .border({ width: { right: this.wide ? 1 : 0 }, color: $r('app.color.hairline') })
    .id('login_welcome_texture')
  }

  build() {
    SafeAreaBackground({ color: $r('app.color.surface_soft'), topOnly: !this.wide,
      content: (): void => this.texture() })
  }
}
