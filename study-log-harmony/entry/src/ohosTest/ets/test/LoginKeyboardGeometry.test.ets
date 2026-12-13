import { abilityDelegatorRegistry, Driver, ON, WindowMode } from '@kit.TestKit';
import { KeyboardAvoidMode, UIContext, window } from '@kit.ArkUI';
import { describe, expect, it, xit } from '@ohos/hypium';
import { deviceInfo } from '@kit.BasicServicesKit';
import { checkLoginBounds } from './LoginBounds';

async function reveal(driver: Driver, context: UIContext, id: string): Promise<void> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const bounds = await (await driver.findComponent(ON.id('login_scroll'))).getBounds();
    const target = context.getComponentUtils().getRectangleById(id);
    const area = context.getComponentUtils().getRectangleById('login_scroll');
    if (target.windowOffset.y >= area.windowOffset.y - 1 &&
      target.windowOffset.y + target.size.height <= area.windowOffset.y + area.size.height + 1) return;
    // Keep gestures in the current viewport and outside the form's text inputs.
    const below = target.windowOffset.y > area.windowOffset.y;
    await driver.swipe(bounds.right - 24, below ? bounds.bottom - 80 : bounds.top + 80,
      bounds.right - 24, below ? bounds.top + 80 : bounds.bottom - 80, 600);
    await driver.delayMs(500);
  }
  throw new Error(`Login control is not reachable: ${id}`);
}

export default function loginKeyboardGeometryTest(): void {
  describe('LoginKeyboardGeometry', () => {
    it('keepsTheLoginInsideTheWindowAndRestoresItsLayoutAfterResize', 0, async () => {
      const driver = Driver.create();
      const delegator = abilityDelegatorRegistry.getAbilityDelegator();
      await delegator.startAbility({ bundleName: abilityDelegatorRegistry.getArguments().bundleName,
        abilityName: 'EntryAbility' });
      await driver.waitForComponent(ON.id('login_origin_input'), 10000);
      await driver.delayMs(1000);
      const ability = await abilityDelegatorRegistry.getAbilityDelegator().getCurrentTopAbility();
      const main = await window.getLastWindow(ability.context);
      const context = main.getUIContext();
      const geometry = context.getComponentUtils();
      checkLoginBounds(main);
      if (deviceInfo.deviceType !== '2in1' && !main.isInFreeWindowMode()) return;
      const appWindow = await driver.findWindow({ bundleName: abilityDelegatorRegistry.getArguments().bundleName });
      const mode = await appWindow.getWindowMode();
      const original = main.getWindowProperties().windowRect;
      try {
        if (mode === WindowMode.FULLSCREEN) await appWindow.resume();
        await main.resize(Math.round(context.vp2px(480)), Math.round(context.vp2px(800)));
        await driver.delayMs(1500);
        checkLoginBounds(main);
        expect(context.px2vp(geometry.getRectangleById('login_surface').size.width) < 840).assertTrue();
        const initial = geometry.getRectangleById('login_app_icon');
        await main.resize(Math.round(context.vp2px(900)), Math.round(context.vp2px(800)));
        await driver.delayMs(1500);
        checkLoginBounds(main);
        expect(context.px2vp(geometry.getRectangleById('login_surface').size.width) >= 840).assertTrue();
        expect(geometry.getRectangleById('login_identity_statement').size.height > 0).assertTrue();
        expect(!!await driver.findComponent(ON.id('login_origin_input'))).assertTrue();
        expect(geometry.getRectangleById('login_submit_button').size.height > 0).assertTrue();
        await main.resize(Math.round(context.vp2px(480)), Math.round(context.vp2px(800)));
        await driver.delayMs(1500);
        checkLoginBounds(main);
        expect(context.px2vp(geometry.getRectangleById('login_surface').size.width) < 840).assertTrue();
        expect(Math.abs(geometry.getRectangleById('login_app_icon').windowOffset.y - initial.windowOffset.y) < 2).assertTrue();
      } finally {
        await main.resize(original.width, original.height);
        if (mode === WindowMode.FULLSCREEN) await appWindow.maximize();
        await driver.delayMs(1500);
      }
    });
    const phoneIt = deviceInfo.deviceType === 'phone' ? it : xit;
    phoneIt('keepsTheConnectionFormReachableWithTheKeyboardOpen', 0, async () => {
      const delegator = abilityDelegatorRegistry.getAbilityDelegator();
      const driver = Driver.create();
      await delegator.startAbility({ bundleName: abilityDelegatorRegistry.getArguments().bundleName,
        abilityName: 'EntryAbility' });
      await driver.waitForComponent(ON.id('login_origin_input'), 10000);
      await driver.delayMs(1000);
      const ability = await delegator.getCurrentTopAbility();
      const main = await window.getLastWindow(ability.context);
      const context = main.getUIContext();
      const geometry = context.getComponentUtils();
      const initialTitle = geometry.getRectangleById('login_identity_statement');
      const initialIcon = geometry.getRectangleById('login_app_icon');
      const scroll = await driver.findComponent(ON.id('login_scroll'));
      checkLoginBounds(main);
      const initialViewport = geometry.getRectangleById('login_scroll');
      const initialBottom = initialViewport.windowOffset.y + initialViewport.size.height;
      const initialOrigin = await (await driver.findComponent(ON.id('login_origin_input'))).getText();
      const initialPassword = await (await driver.findComponent(ON.id('login_password_input'))).getText();
      expect(initialPassword.length).assertEqual(0);
      try {
        // Invalid origin fails locally, without contacting any configured server.
        await (await driver.findComponent(ON.id('login_origin_input'))).inputText('not-a-server');
        await driver.pressBack();
        await reveal(driver, context, 'login_password_input');
        await (await driver.findComponent(ON.id('login_password_input'))).inputText('synthetic-invalid-password');
        await driver.pressBack();
        await reveal(driver, context, 'login_submit_button');
        await (await driver.findComponent(ON.id('login_submit_button'))).click();
        await driver.delayMs(500);
        expect((await (await driver.findComponent(ON.id('login_feedback'))).getText()).length > 0).assertTrue();
        for (const inputId of ['login_origin_input', 'login_password_input', 'login_origin_input', 'login_password_input']) {
          await reveal(driver, context, inputId);
          const input = await driver.findComponent(ON.id(inputId));
          expect(!!input).assertTrue();
          await input.click();
          await driver.delayMs(1000);
          expect(AppStorage.get<boolean>('softwareKeyboardVisible')).assertTrue();
          expect(context.getKeyboardAvoidMode()).assertEqual(KeyboardAvoidMode.RESIZE);
          const viewport = geometry.getRectangleById('login_scroll');
          const title = geometry.getRectangleById('login_identity_statement');
          const field = geometry.getRectangleById(inputId);
          const hitBounds = await scroll.getBounds();
          await delegator.print(`PublicLoginGeometry ${inputId} viewport=${JSON.stringify(viewport)} title=${JSON.stringify(title)} field=${JSON.stringify(field)} hitBounds=${JSON.stringify(hitBounds)}\n`);
          // Layout, UiTest hit bounds and actual pixels are separate evidence.
          const viewBottom = viewport.windowOffset.y + viewport.size.height;
          expect(Math.abs(viewport.windowOffset.y - initialViewport.windowOffset.y) < 2).assertTrue();
          expect(viewBottom < initialBottom).assertTrue();
          expect(title.size.height > 0 && Math.abs(title.size.height - initialTitle.size.height) < 1).assertTrue();
          expect(field.windowOffset.y + field.size.height <= viewBottom + 1).assertTrue();
          if (inputId === 'login_password_input') {
            const feedback = geometry.getRectangleById('login_feedback');
            const button = geometry.getRectangleById('login_submit_button');
            expect(feedback.windowOffset.y + feedback.size.height <= viewBottom + 1).assertTrue();
            expect(button.windowOffset.y + button.size.height <= viewBottom + 1).assertTrue();
          }
          await reveal(driver, context, 'login_submit_button');
          const submit = await driver.findComponent(ON.id('login_submit_button'));
          expect(!!submit).assertTrue();
          const submitBounds = await submit.getBounds();
          expect(submitBounds.bottom <= (await scroll.getBounds()).bottom + 1).assertTrue();
          expect(submitBounds.bottom > submitBounds.top).assertTrue();
          await scroll.scrollToTop();
          await driver.delayMs(400);
          const atTop = geometry.getRectangleById('login_app_icon');
          expect(atTop.windowOffset.y >= main.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM).topRect.height).assertTrue();
          const scrollHit = await scroll.getBounds();
          const x = scrollHit.right - 24;
          await driver.swipe(x, scrollHit.bottom - 80, x, scrollHit.top + 80, 600);
          const scrolledIcon = geometry.getRectangleById('login_app_icon');
          expect(scrolledIcon.windowOffset.y < main.getWindowAvoidArea(window.AvoidAreaType.TYPE_SYSTEM).topRect.height).assertTrue();
          await delegator.print(`PublicLoginScrolled ${inputId} icon=${JSON.stringify(scrolledIcon)}\n`);
          await driver.pressBack();
          await driver.delayMs(700);
          expect(AppStorage.get<boolean>('softwareKeyboardVisible')).assertFalse();
          await scroll.scrollToTop();
          const restored = geometry.getRectangleById('login_app_icon');
          expect(Math.abs(restored.windowOffset.y - initialIcon.windowOffset.y) < 2).assertTrue();
          const restoredViewport = geometry.getRectangleById('login_scroll');
          expect(Math.abs(restoredViewport.windowOffset.y + restoredViewport.size.height - initialBottom) < 2).assertTrue();
          checkLoginBounds(main);
        }
        // Re-create the real page without resetting instance preferences or tokens.
        await main.loadContent('pages/Index');
        await driver.waitForComponent(ON.id('login_origin_input'), 10000);
        await driver.delayMs(1000);
        const reopenedIcon = main.getUIContext().getComponentUtils().getRectangleById('login_app_icon');
        expect(Math.abs(reopenedIcon.windowOffset.y - initialIcon.windowOffset.y) < 2).assertTrue();
      } catch (error) {
        await delegator.print(`PublicLoginFailure ${String(error)}\n`);
        throw new Error(String(error));
      } finally {
        if (AppStorage.get<boolean>('softwareKeyboardVisible')) await driver.pressBack();
        // Reload the saved connection form, including after a failed test gesture.
        await main.loadContent('pages/Index');
        await driver.waitForComponent(ON.id('login_origin_input'), 10000);
        await driver.delayMs(700);
        await (await driver.findComponent(ON.id('login_scroll'))).scrollToTop();
        expect(await (await driver.findComponent(ON.id('login_origin_input'))).getText()).assertEqual(initialOrigin);
        expect(await (await driver.findComponent(ON.id('login_password_input'))).getText()).assertEqual(initialPassword);
      }
    });
  });
}
