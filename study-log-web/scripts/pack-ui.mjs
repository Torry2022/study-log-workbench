import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// Package only the UI source and the local assets referenced by its public styles.
const web = path.resolve(import.meta.dirname, '..');
const ui = path.join(web, 'packages/ui');
const output = path.resolve(process.argv[2] || path.join(web, '../.local/ui'));
const stage = await mkdtemp(path.join(os.tmpdir(), 'study-log-ui-'));
try {
  await mkdir(output, { recursive: true });
  const files = ['package.json', 'index.ts'];
  for (const dir of ['components', 'hooks', 'styles']) {
    for (const entry of await readdir(path.join(ui, dir), { withFileTypes: true })) {
      if (!entry.isFile() || !/^[\w-]+\.(?:tsx?|css)$/.test(entry.name)) throw Error('Unexpected package entry: ' + entry.name);
      files.push(dir + '/' + entry.name);
    }
  }
  const copyText = async (from, to) => writeFile(to, (await readFile(from, 'utf8')).replaceAll('\r\n', '\n'));
  for (const file of files) {
    const target = path.join(stage, file);
    await mkdir(path.dirname(target), { recursive: true });
    await copyText(path.join(ui, file), target);
  }
  await copyText(path.join(web, '../LICENSE'), path.join(stage, 'LICENSE'));
  await mkdir(path.join(stage, 'assets'));
  const assets = ['app-logo-light.svg', 'app-logo-dark.svg',
    'login-belt-falling.svg', 'login-belt-rising.svg', 'login-knowledge-texture.svg',
    'login-markdown-marker.svg', 'login-markdown-marker-dark.svg',
    'fonts/Inter.woff2', 'fonts/Inter-OFL.txt', 'fonts/Gelasio.ttf', 'fonts/Gelasio-OFL.txt',
    'fonts/JetBrainsMono.ttf', 'fonts/JetBrainsMono-OFL.txt', 'fonts/PaperMono.woff2', 'fonts/PaperMono-OFL.txt',
    'fonts/NotoSansSC-Common.woff2', 'fonts/NotoSansSC.woff2', 'fonts/NotoSansSC-OFL.txt',
    'fonts/NotoSerifSC-Common.woff2', 'fonts/NotoSerifSC.woff2', 'fonts/NotoSerifSC-Variable-OFL.txt'];
  for (const asset of assets) {
    const from = path.join(web, 'public', asset), to = path.join(stage, 'assets', path.basename(asset));
    // Do not inherit executable bits from mounted source files.
    if (/\.(txt|svg)$/.test(asset)) await copyText(from, to);
    else await writeFile(to, await readFile(from));
  }
  const [result] = JSON.parse(execFileSync(process.execPath, [
    process.env.npm_execpath, 'pack', '--ignore-scripts', '--json', '--pack-destination', stage,
  ], { cwd: stage, encoding: 'utf8' }));
  const versions = JSON.parse(await readFile(path.join(web, 'scripts/ui-integrity.json'), 'utf8'));
  if (versions[result.version] !== result.integrity) {
    throw Error('UI version not registered or changed. Register a new version in scripts/ui-integrity.json: ' +
      result.version + ' ' + result.integrity);
  }
  const target = path.join(output, result.filename);
  try {
    await copyFile(path.join(stage, result.filename), target, constants.COPYFILE_EXCL);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const previous = 'sha512-' + createHash('sha512').update(await readFile(target)).digest('base64');
    if (result.integrity !== previous) throw Error('Different package already exists: ' + result.filename + '. Bump the version before distributing a change.');
  }
  console.log(result.filename, result.integrity);
} finally {
  await rm(stage, { recursive: true, force: true });
}
