import { createHash } from 'node:crypto';
import { lstat, readFile, readdir } from 'node:fs/promises';
import path from 'node:path';

// Hash the module inputs only. Generated indexes, dependencies and build products are not sources.
export async function arkuiSources(root) {
  const names = ['Index.ets', 'LICENSE', 'build-profile.json5', 'hvigorfile.ts', 'oh-package.json5'];
  async function visit(dir) {
    const folder = path.join(root, dir);
    if (!(await lstat(folder)).isDirectory()) throw Error('Invalid module folder: ' + dir);
    for (const item of await readdir(folder, { withFileTypes: true })) {
      const file = dir + '/' + item.name;
      if (item.isDirectory()) await visit(file);
      else names.push(file);
    }
  }
  await visit('src');
  const hash = createHash('sha512');
  const files = new Map();
  for (const name of names.sort()) {
    const file = path.join(root, name);
    if (!(await lstat(file)).isFile() || (name !== 'LICENSE' && !/\.(?:ets|ts|svg|png|json5?)$/.test(name))) {
      throw Error('Unexpected module input: ' + name);
    }
    const bytes = await readFile(file);
    const content = name.endsWith('.png') ? bytes : Buffer.from(bytes.toString('utf8').replaceAll('\r\n', '\n'));
    hash.update(name + '\0' + content.byteLength + '\0').update(content);
    files.set(name, content);
  }
  return { files, integrity: 'sha512-' + hash.digest('base64') };
}
