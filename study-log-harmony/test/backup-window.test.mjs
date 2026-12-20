import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const component = name => readFile(new URL('../entry/src/main/ets/features/logs/components/' + name + '.ets',
  import.meta.url), 'utf8');

test('history sizes the picker independently of the comparison and its sidebar', async () => {
  const panel = await component('BackupPanel');
  const shell = await component('BackupWindow');
  assert.match(panel, /BackupWindow\(\{[\s\S]*comparing: !!this.selected/);
  assert.doesNotMatch(panel, /previewEmpty|选择一个历史版本/);
  assert.match(shell, /return this.comparing && \(!this.desktop\(\) \|\| this.maximized\)/);
  assert.match(shell, /height\([^\n]*this.comparing \? '85%' : LayoutPolicy.wrapContent/);
  assert.match(shell, /maxHeight: this.comparing \? '100%' : this.desktop\(\) \? '78%' : '90%'/);
  assert.match(shell, /AppModalScrim\(\{ onDismiss: \(\) => \{ if \(!this.busy\) this.onClose\(\)/);
  assert.match(shell, /if \(this.comparing\) \{\s*Row\(\) \{\s*if \(this.split\) \{\s*this.list\(\)/);
  assert.match(shell, /this.comparison\(\)[\s\S]*\} else \{\s*this.list\(\)/);
  assert.match(shell, /private surface\(\) \{\s*Flex\(\{ direction: FlexDirection.Column/);
  assert.match(shell, /Scroll\(this.versionScroller\)[\s\S]*initialOffset\(\{ xOffset: 0, yOffset: this.listOffset \}\)/);
  assert.match(shell, /onScrollStop\(\(\) => this.listOffset = Math.max\(0, this.versionScroller.currentOffset\(\).yOffset\)\)/);
  assert.match(shell, /const split = Number\(area.width\) >= COMPARISON_SPLIT_WIDTH/);
  assert.match(shell, /if \(!this.comparing \|\| this.split\) \{[\s\S]*id\('backup_close'\)[\s\S]*\} else \{\s*SearchPageHeader/);
  assert.match(shell, /if \(this.comparing && this.desktop\(\)\) \{\s*ToolbarAction/);
  assert.match(shell, /backLabel: '返回版本列表'/);
  assert.match(shell, /backAvailable: !this.busy/);
  assert.match(shell, /Text\(this.timestamp\)[\s\S]*if \(this.order\)[\s\S]*Text\(this.sizeLabel\)/);
});

test('single-column comparison shows the selected timestamp once, above the side controls', async () => {
  const shell = await component('BackupWindow');
  const css = await readFile(new URL('../entry/src/main/resources/rawfile/editor/backup.css', import.meta.url), 'utf8');
  assert.match(shell, /Text\(this.version\)[\s\S]*ComparisonTabs[\s\S]*backup_side_/);
  assert.match(css, /html\.single-column header\{display:none\}/);
});

test('highlight review uses the same comparison width and only applies a rendered draft', async () => {
  const review = await component('LogHighlightReview');
  const shell = await component('BackupWindow');
  for (const source of [shell, review]) {
    assert.match(source, /ComparisonTabs\(\{/);
    assert.match(source, /Number\(area.width\) >= COMPARISON_SPLIT_WIDTH/);
  }
  assert.match(review, /comparisonSide: string = 'historical'/);
  assert.match(review, /available: this.available && this.webContentReady/);
  assert.match(review, /onRetry: \(\) => this.render\(\)/);
  const select = review.slice(review.indexOf('private selectComparisonSide('), review.indexOf('private async render('));
  assert.match(select, /runJavaScript\(this.comparisonLayout\(\)\)/);
  assert.doesNotMatch(select, /renderBackup|this.render\(/);
});
