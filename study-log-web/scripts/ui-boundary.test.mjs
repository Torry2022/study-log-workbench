import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

const web = path.resolve(import.meta.dirname, '..');
const root = path.join(web, 'packages/ui');
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));

test('UI source is independent of application modules and server code', async () => {
  const peers = Object.keys(manifest.peerDependencies);
  const files = await readdir(root, { recursive: true });
  for (const file of files.filter(file => /\.tsx?$/.test(file))) {
    const source = await readFile(path.join(root, file), 'utf8');
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (peers.includes(fileName)) continue;
      const target = path.resolve(root, path.dirname(file), fileName);
      assert.ok(fileName.startsWith('.') && target.startsWith(root + path.sep), file + ' imports ' + fileName);
    }
  }
});

test('shared components and hooks have no shadow copy in the application', async () => {
  for (const folder of ['components', 'hooks']) {
    for (const file of await readdir(path.join(root, folder))) {
      await assert.rejects(stat(path.join(web, folder, file)), { code: 'ENOENT' }, file);
    }
  }
});

test('applications do not redeclare base surfaces or the global feedback timer', async () => {
  for (const file of await readdir(path.join(web, 'app'), { recursive: true })) {
    if (!file.endsWith('.css')) continue;
    const css = await readFile(path.join(web, 'app', file), 'utf8');
    // Match only bare root declarations. Scoped layouts and content remain application-owned.
    assert.doesNotMatch(css, /^\s*\.(?:button|ui-dialog|ui-backdrop|toast|theme-logo|theme-menu|topbar|confirmation-backdrop|settings-dialog|mobile-action-sheet|mobile-sheet-backdrop)\s*\{/m, file);
  }
  for (const file of await readdir(path.join(web, 'components'), { recursive: true })) {
    if (!file.endsWith('.tsx')) continue;
    const body = await readFile(path.join(web, 'components', file), 'utf8');
    assert.doesNotMatch(body, /className="(?:toast|confirmation-backdrop|ui-backdrop|mobile-sheet-backdrop)"|setTimeout\(\(\)\s*=>\s*setFeedback\(null\)/, file);
  }
});

test('desktop chrome and small-screen actions use the public package entry', async () => {
  const chrome = await readFile(path.join(web, 'components/WorkspaceChrome.tsx'), 'utf8');
  for (const name of ['WorkspaceHeader', 'WorkspaceSidebar', 'QuickSettingsSheet']) assert.ok(chrome.includes('<' + name));
  assert.match(await readFile(path.join(web, 'app/layout.tsx'), 'utf8'), /@study-log\/ui\/styles\/ui.css/);
});
