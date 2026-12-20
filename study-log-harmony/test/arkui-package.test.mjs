import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { arkuiSources } from '../scripts/arkui-sources.mjs';

const root = path.resolve(import.meta.dirname, '..');
const { files, integrity } = await arkuiSources(path.join(root, 'workbench_ui'));
const manifest = JSON.parse(files.get('oh-package.json5'));
const api = files.get('Index.ets').toString();

test('the local HAR version identifies all source and resource inputs', async () => {
  const versions = JSON.parse(await readFile(path.join(root, 'scripts/arkui-integrity.json'), 'utf8'));
  const lock = JSON.parse(await readFile(path.join(root, 'entry/oh-package-lock.json5'), 'utf8'));
  assert.equal(manifest.name, '@study-log/arkui');
  assert.equal(lock.packages['@study-log/arkui@../workbench_ui'].version, manifest.version);
  assert.equal(integrity, versions[manifest.version], 'Bump the HAR version, refresh the lock and register its source digest');
});

test('ArkUI components depend only on the module and platform UI services', () => {
  assert.deepEqual(manifest.dependencies, {});
  const kits = new Set([
    '@kit.AbilityKit', '@kit.ArkGraphics2D', '@kit.ArkUI', '@kit.BasicServicesKit', '@kit.ImageKit',
    '@kit.InputKit', '@ohos.curves', '@ohos.display', '@ohos.measure'
  ]);
  for (const [name, input] of files) {
    if (!name.endsWith('.ets')) continue;
    const source = input.toString();
    for (const [, specifier] of source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      if (kits.has(specifier)) continue;
      const target = path.posix.join(path.posix.dirname(name), specifier + '.ets');
      assert.ok(specifier.startsWith('.') && files.has(target), name + ' imports ' + specifier);
    }
  }
  for (const symbol of ['WorkspaceWindow', 'AppSheetFrame', 'AppModalFrame', 'QuickSettingsPanel', 'ComparisonTabs', 'COMPARISON_SPLIT_WIDTH', 'appFeedback']) {
    assert.ok(api.includes(symbol), symbol);
  }
});
