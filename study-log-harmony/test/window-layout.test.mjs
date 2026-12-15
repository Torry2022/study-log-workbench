import { uiRoot, readUi } from './arkui-source.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const root = new URL('../entry/src/main/ets/', import.meta.url);
const source = file => readFile(new URL(file, root), 'utf8');
const config = await readUi('common/AppConfig.ets');
const height = Number(config.match(/DESKTOP_TITLE_HEIGHT: number = (\d+)/)[1]);
const code = ts.transpileModule((await readUi('app/WorkspaceWindow.ets')).replace(/^import .*;\r?\n/gm, ''), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText;

function setup(deviceType = 'tablet') {
  const state = new Map(), listeners = new Map(), desktop = {}, exports = {}, events = [];
  const main = {
    size: 1000, bottom: [16, 32], free: false, decor: 37, visible: true, movable: true, fail: '',
    on(name, handler) {
      if (this.fail === name) throw new Error('Window unavailable');
      events.push(name);
      listeners.set(name, handler);
    },
    off(name, handler) { if (listeners.get(name) === handler) listeners.delete(name); },
    getUIContext() { return { px2vp: value => value / 2 }; },
    getWindowProperties() { return { windowRect: { height: this.size } }; },
    getWindowAvoidArea(type) { return { bottomRect: { height: this.bottom[type] } }; },
    isInFreeWindowMode() { return this.free; },
    getWindowDecorHeight() { return this.decor; },
    setWindowDecorHeight(value) { this.decor = value; },
    setWindowTitleMoveEnabled(value) { this.movable = value; },
    setWindowDecorVisible(value) {
      if (this.fail === 'decor' && !value) throw new Error('Unsupported decoration');
      this.visible = value;
    }
  };
  vm.runInNewContext(code, {
    exports, deviceInfo: { deviceType }, DesktopWindow: desktop, DESKTOP_TITLE_HEIGHT: height,
    window: { AvoidAreaType: { TYPE_SYSTEM: 0, TYPE_NAVIGATION_INDICATOR: 1 } },
    AppStorage: { setOrCreate: (key, value) => state.set(key, value) }
  });
  return { main, state, events, listeners, desktop, layout: new exports.WorkspaceWindow(main) };
}

test('tablet window transitions restore system controls and retain just one set of observers', () => {
  const { main, layout, listeners, state, desktop, events } = setup();
  main.fail = 'freeWindowModeChange';
  layout.observe();
  assert.equal(listeners.size, 3);
  main.fail = '';
  main.free = true;
  layout.observe();
  layout.observe();
  assert.equal(events.length, 4);
  assert.equal(desktop.mainWindow, main);
  assert.equal(state.get('desktopWindowChrome'), true);
  assert.deepEqual([main.decor, main.visible, main.movable], [height, false, false]);
  const mode = listeners.get('freeWindowModeChange');
  mode(false);
  assert.deepEqual([main.decor, main.visible, main.movable], [37, true, true]);
  assert.equal(desktop.mainWindow, undefined);
  assert.equal(state.get('desktopWindowChrome'), false);
  main.fail = 'decor';
  mode(true);
  assert.equal(state.get('desktopWindowChrome'), false);
  assert.deepEqual([main.decor, main.visible, main.movable], [37, true, true]);
  main.fail = '';
  mode(true);
  layout.dispose();
  mode(true);
  assert.equal(state.get('desktopWindowChrome'), false);
  assert.equal(desktop.mainWindow, undefined);
  assert.equal(listeners.size, 0);
});

test('phone and desktop defaults do not require free window support', () => {
  for (const device of ['phone', '2in1']) {
    const { main, layout, listeners, desktop } = setup(device);
    delete main.isInFreeWindowMode;
    layout.observe();
    assert.equal(listeners.has('freeWindowModeChange'), false);
    assert.equal(desktop.mainWindow, device === '2in1' ? main : undefined);
    layout.dispose();
  }
});

test('rotation and keyboard changes recalculate the available bounds without adding overlapping bars', () => {
  const { main, state, listeners, layout } = setup();
  layout.observe();
  assert.equal(state.get('windowHeightVp'), 500);
  assert.equal(state.get('windowBottomAvoidPx'), 32);
  const keyboard = listeners.get('keyboardHeightChange');
  keyboard(320);
  assert.equal(state.get('softwareKeyboardTopPx'), 680);
  main.bottom = [52, 24];
  listeners.get('avoidAreaChange')();
  assert.equal(state.get('windowBottomAvoidPx'), 52);
  main.size = 640;
  listeners.get('windowSizeChange')();
  assert.equal(state.get('windowHeightVp'), 320);
  assert.equal(state.get('softwareKeyboardTopPx'), 320);
  keyboard(0);
  assert.equal(state.get('softwareKeyboardVisible'), false);
  assert.equal(state.get('softwareKeyboardTopPx'), 0);
  layout.dispose();
  keyboard(120);
  assert.equal(state.get('softwareKeyboardHeightPx'), 0);
  assert.equal(state.get('windowHeightVp'), 0);
  assert.equal(state.get('windowBottomAvoidPx'), 0);
});

test('short touch windows use the bottom sheet inset without padding centered or desktop sheets', async () => {
  const frame = await readUi('common/ui/AppSheetFrame.ets');
  const placement = frame.slice(frame.indexOf('export function useBottomSheet'), frame.indexOf('export function actionSheetOptions'));
  const padding = frame.slice(frame.indexOf('  private bottomPadding'), frame.indexOf('  build()'));
  const { outputText } = ts.transpileModule(placement + 'export class Frame {' + padding + '}', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports, WorkspaceBreakpoint: { COMPACT: 'compact' } });
  const sheet = Object.assign(new exports.Frame(), {
    windowBottomAvoidPx: 94, windowHeightVp: 360, breakpoint: 'medium',
    desktop: false, keyboardVisible: false, getUIContext: () => ({ px2vp: px => px / 3.5 })
  });
  assert.equal(sheet.bottomPadding(), 94 / 3.5);
  sheet.desktop = true;
  assert.equal(sheet.bottomPadding(), 0);
  sheet.desktop = false;
  sheet.windowHeightVp = 600;
  assert.equal(sheet.bottomPadding(), 0);
  sheet.breakpoint = 'compact';
  assert.equal(sheet.bottomPadding(), 94 / 3.5);
  sheet.keyboardVisible = true;
  assert.equal(sheet.bottomPadding(), 0);
  sheet.keyboardVisible = false;
  sheet.windowBottomAvoidPx = 0;
  assert.equal(sheet.bottomPadding(), 0);
});

test('pages delegate system edges, keyboard geometry and sheet placement to their shared frames', async () => {
  const edgeOwners = new Set(['common/ui/SafeAreaBackground.ets', 'common/ui/ContentRefresh.ets',
    'common/ui/AppModalScrim.ets', 'app/components/WorkspaceDrawerFrame.ets']);
  const insetOwners = new Set(['app/WorkspaceWindow.ets', 'common/ui/AppFeedback.ets', 'common/ui/AppSheetFrame.ets']);
  const shared = new Set((await readdir(uiRoot, { recursive: true })).map(path => path.replaceAll('\\', '/')));
  for (const tree of [root, uiRoot]) {
    for (const path of await readdir(tree, { recursive: true })) {
      if (!path.endsWith('.ets')) continue;
      const file = path.replaceAll('\\', '/');
      if (tree === root) {
        assert.ok(!shared.has(file) || file === 'app/DesktopMenu.ets' || file === 'common/AppConfig.ets', file);
      }
      const text = await readFile(new URL(file, tree), 'utf8');
      if (file !== 'app/WorkspaceWindow.ets') {
        assert.doesNotMatch(text, /\.getWindowAvoidArea\(|\.on\(['"](?:avoidAreaChange|keyboardHeightChange|freeWindowModeChange)['"]/, file);
      }
      if (!edgeOwners.has(file)) assert.doesNotMatch(text, /\.(?:expandSafeArea|ignoreLayoutSafeArea)\(/, file);
      if (!insetOwners.has(file)) assert.doesNotMatch(text, /windowBottomAvoidPx/, file);
      if (file !== 'common/ui/AppSheetFrame.ets') assert.doesNotMatch(text, /SheetType\.(?:CENTER|BOTTOM)/, file);
      for (const match of text.matchAll(/\.bindSheet\(([^;]{0,230})/g)) {
        const binding = match[1].match(/^[^,]+,\s*this\.(\w+)\(\),\s*(?:action|link)SheetOptions\(/);
        assert.ok(binding, file);
        assert.match(text, new RegExp(binding[1] + '\\(\\)\\s*\\{\\s*AppSheetFrame\\('), file);
      }
    }
  }
});

test('the login background is outside the clipped form and the desktop inset follows its title bar', async () => {
  const frame = await readUi('app/components/LoginFrame.ets');
  const texture = frame.slice(frame.indexOf('  build()'), frame.indexOf("id('login_welcome_backdrop')"));
  assert.match(texture, /LoginBackdrop\(/);
  assert.doesNotMatch(texture, /\.clip\(true\)|Scroll\(/);
  assert.match(await readUi('app/components/LoginBackdrop.ets'), /SafeAreaBackground\(/);
  assert.match(await readUi('app/components/DesktopTitleBar.ets'), /\.height\(DESKTOP_TITLE_HEIGHT\)/);
  const modal = await readUi('common/ui/AppModalFrame.ets');
  assert.match(modal, /desktopWindowChrome \? DESKTOP_TITLE_HEIGHT : 0/);
  assert.match(modal, /bottom: keyboardFrameInset\(/);
});

test('note actions stay outside the scrolling form when the keyboard resizes its window', async () => {
  const notes = await source('features/notes/NotesPage.ets');
  const editor = notes.slice(notes.indexOf('  private editor()'), notes.indexOf("id('note_save')"));
  assert.match(editor, /Scroll\(this\.editorScroller\)[\s\S]*?\.id\('note_editor_scroll'\)\.layoutWeight\(1\)/);
  assert.match(editor, /Number\(oldArea\.width\) === Number\(newArea\.width\)\) return;/);
  assert.match(editor, /\.onAreaChange\([\s\S]*?this\.editorActions\(\)/);
  assert.match(notes, /id\('note_editor_actions'\)[\s\S]{0,220}\.flexShrink\(0\)/);
});

test('link search keeps its calendar in the search field, including in narrow windows', async () => {
  const picker = await source('common/editor/EditorLinkPicker.ets');
  assert.match(picker, /showDateToggle: true, dateActive: this\.date\.length > 0/);
  assert.match(picker, /onDateToggle: \(\) => this\.chooseDate\(\)/);
  assert.doesNotMatch(picker, /this\.calendarButton\(/);
  assert.match(picker, /if \(this\.narrow\)[\s\S]*?this\.searchInput\(\)\s*this\.dateFilter\(\)/);
  assert.match(picker, /id\('editor_link_date_filter'\)[\s\S]{0,260}this\.date = ''; this\.search\(true\)/);
});
