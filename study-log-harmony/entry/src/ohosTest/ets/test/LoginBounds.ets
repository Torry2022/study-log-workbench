import { window } from '@kit.ArkUI';
import { expect } from '@ohos/hypium';

// Measure the paint layer and the interactive viewport independently, both relative to the window.
export function checkLoginBounds(main: window.Window): void {
  const ui = main.getUIContext();
  const geometry = ui.getComponentUtils();
  const surface = geometry.getRectangleById('login_surface');
  const texture = geometry.getRectangleById('login_welcome_texture');
  const icon = geometry.getRectangleById('login_app_icon');
  const scroll = geometry.getRectangleById('login_scroll');
  const rect = main.getWindowProperties().windowRect;
  const system = main.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM);
  const indicator = main.getWindowAvoidArea(window.AvoidAreaType.TYPE_NAVIGATION_INDICATOR);
  const bottom = rect.height - Math.max(system.bottomRect.height, indicator.bottomRect.height);
  const desktop = AppStorage.get<boolean>('desktopWindowChrome') === true;
  const wide = ui.px2vp(surface.size.width) >= 840;
  expect(surface.size.width > 0 && scroll.size.height > 0 && icon.size.height > 0).assertTrue();
  expect(surface.windowOffset.y >= system.topRect.height - 1).assertTrue();
  expect(icon.windowOffset.y >= surface.windowOffset.y - 1).assertTrue();
  expect(scroll.windowOffset.y >= surface.windowOffset.y - 1).assertTrue();
  expect(scroll.windowOffset.y + scroll.size.height <= bottom + 1).assertTrue();
  expect(Math.abs(texture.windowOffset.y - (desktop ? surface.windowOffset.y : 0)) < 2).assertTrue();
  expect(Math.abs(texture.size.width - surface.size.width * (wide ? 0.55 : 1)) < 2).assertTrue();
  if (wide) {
    const edge = desktop ? surface.windowOffset.y + surface.size.height : rect.height;
    expect(Math.abs(texture.windowOffset.y + texture.size.height - edge) < 2).assertTrue();
    expect(scroll.windowOffset.x >= texture.windowOffset.x + texture.size.width - 1).assertTrue();
  } else {
    const backdrop = geometry.getRectangleById('login_welcome_backdrop');
    expect(Math.abs(texture.windowOffset.y + texture.size.height -
      backdrop.windowOffset.y - backdrop.size.height) < 2).assertTrue();
    expect(Math.abs(scroll.size.width - surface.size.width) < 2).assertTrue();
  }
}
