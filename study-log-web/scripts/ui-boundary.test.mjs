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
