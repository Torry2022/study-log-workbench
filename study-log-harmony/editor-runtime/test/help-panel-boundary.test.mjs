import { readUi } from '../../test/arkui-source.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(`../../entry/src/main/ets/${path}.ets`, import.meta.url), 'utf8');

test('help owns presentation while shell retains visibility, closing and transitions', async () => {
  const shell = await read('pages/Index');
  const panel = await read('app/components/HelpPanel');
  assert.match(shell, /HelpPanel\(\{ onClose: \(\) => this.closeHelp\(\) \}\)\.zIndex\(100\)/);
  assert.doesNotMatch(shell, /private (helpAction|desktopHelpDialog|compactHelpDialog|helpShortcut)\(/);
  assert.match(panel, /@Consume\('workspaceBreakpoint'\)/);
  assert.match(panel, /onClose: \(\) => void/);
  assert.match(panel, /AppModalScrim\(\{ onDismiss: this.onClose \}\)/);
  assert.doesNotMatch(panel, /apiClient|AppStorage|preferences|@Storage|@Link|closeHelp|floatingSurfaceTransition/);
  assert.equal((panel.match(/key\('help_close_button'\)/g) || []).length, 2);
  assert.match(panel, /width\('76%'\)\.height\('84%'\)\.constraintSize\(\{ maxWidth: 760, maxHeight: 780 \}\)/);
  const phone = panel.slice(panel.indexOf('  private compactHelpDialog()'));
  assert.match(phone, /width\('94%'\)\.constraintSize\(\{ maxWidth: 540, maxHeight: '90%' \}\)/);
  assert.match(phone, /height\(58\)\.flexShrink\(0\)/);
  assert.match(phone, /flexShrink\(1\)\.constraintSize\(\{ maxHeight: 580 \}\)/);
});

test('help groups only enabled shortcuts by workspace context', async () => {
  const panel = await read('app/components/HelpPanel');
  const editor = await readFile(new URL('../src/editor.js', import.meta.url), 'utf8');
  const shell = await read('pages/Index');
  const qa = await read('features/qa/QaPage');
  const groups = ['全局', '搜索与阅读', '源码常用编辑', '源码查找与选中', 'Markdown 排版', '知识问答'];
  let previous = -1;
  for (const group of groups) {
    const position = panel.indexOf(`Text('${group}')`);
    assert.ok(position > previous, `${group} should follow the documented scenario order`);
    previous = position;
  }
  for (const shortcut of ['Ctrl + Z', 'Ctrl + Y / Ctrl + Shift + Z', 'Alt + ↑ / ↓',
    'Alt + Shift + ↑ / ↓', 'F3 / Shift + F3']) assert.ok(panel.includes(shortcut), shortcut);
  assert.doesNotMatch(panel, /Ctrl \+ D/);
  assert.doesNotMatch(panel, /Ctrl \+ Shift \+ ↑ \/ ↓/);
  assert.match(editor, /keymap\.of\(\[\.\.\.closeBracketsKeymap, \.\.\.defaultKeymap, \.\.\.historyKeymap,/);
  assert.match(editor, /\.\.\.searchKeymap/);
  for (const binding of ["key:'Mod-s'", "key:'Mod-b'", "key:'Mod-i'", "key:'Mod-k'",
    "key:'Mod-Shift-k'", "key:'Tab'", "key:'Shift-Tab'"]) assert.ok(editor.includes(binding), binding);
  assert.match(editor, /\[3, 4, 5, 6\]\.map\(level => \(\{ key:`Ctrl-Alt-\$\{level\}`/);
  assert.match(panel, /Ctrl \+ Alt \+ 3 \/ 4 \/ 5 \/ 6/);
  assert.match(shell, /workspaceKey\(event, KeyCode\.KEYCODE_F, true, true\)/);
  assert.match(shell, /workspaceKey\(event, KeyCode\.KEYCODE_G, true\)/);
  assert.match(qa, /workspaceKey\(event, KeyCode\.KEYCODE_ENTER, false, true\)/);
  assert.match(qa, /workspaceKey\(event, KeyCode\.KEYCODE_ENTER\)/);
});

test('the settings sheet and compact help keep the title visible above a scrollable body', async () => {
  const frame = await readUi('common/ui/AppSheetFrame.ets');
  const menu = await readUi('app/components/QuickSettingsPanel.ets');
  const help = await read('app/components/HelpPanel');
  const compact = help.slice(help.indexOf('  private compactHelpDialog()'), help.indexOf('  build()'));
  assert.match(frame, /maxHeight:[\s\S]*this.windowHeightVp \* 0.9/);
  for (const body of [menu, compact]) {
    assert.match(body, /Flex\(\{ direction: FlexDirection.Column[\s\S]*flexShrink\(0\)[\s\S]*Scroll\([\s\S]*flexShrink\(1\)/);
  }
});

test('compact help describes touch actions before the optional keyboard reference', async () => {
  const panel = await read('app/components/HelpPanel');
  const phone = panel.slice(panel.indexOf('  private compactHelpDialog()'), panel.indexOf('  build()'));
  assert.match(panel, /@State private shortcutsOpen: boolean = false/);
  const [touch, shortcuts] = phone.split('if (this.shortcutsOpen) {');
  assert.match(touch, /按日期打开日志[\s\S]*编辑与保存[\s\S]*查找日志内容[\s\S]*查看历史版本[\s\S]*this.noteHelp\(\)/);
  assert.match(touch, /help_keyboard_toggle[\s\S]*this.toggleShortcuts\(\)/);
  assert.match(panel, /this.shortcutsOpen = !this.shortcutsOpen[\s\S]*if \(!this.shortcutsOpen\) return;[\s\S]*this.helpScroller.scrollTo\(/);
  assert.doesNotMatch(touch, /HelpShortcuts\(\)/);
  assert.equal(shortcuts.match(/this\.\w+HelpShortcuts\(\)/g)?.length, 6);
});
