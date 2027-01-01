import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

import { copyFile } from 'node:fs/promises';
await build({
  entryPoints: [fileURLToPath(new URL('src/split-scroll.js', import.meta.url))],
  bundle: true, minify: true, format: 'iife', target: 'chrome100',
  outfile: fileURLToPath(new URL('../entry/src/main/resources/rawfile/editor/split-scroll.js', import.meta.url))
});
await build({
  entryPoints: [fileURLToPath(new URL('src/editor.js', import.meta.url))],
  bundle: true, minify: true, format: 'iife', target: 'chrome100', legalComments: 'none',
  outfile: fileURLToPath(new URL('../entry/src/main/resources/rawfile/editor/editor.js', import.meta.url))
});

await build({
  entryPoints: [fileURLToPath(new URL('src/backup.js', import.meta.url))],
  bundle: true, minify: true, format: 'iife', target: 'chrome100', legalComments: 'linked',
  outfile: fileURLToPath(new URL('../entry/src/main/resources/rawfile/editor/backup.js', import.meta.url))
});
await copyFile(new URL('src/backup.css', import.meta.url),
  new URL('../entry/src/main/resources/rawfile/editor/backup.css', import.meta.url));
