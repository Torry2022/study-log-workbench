import { build } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export async function preview() {
  const root = path.resolve(import.meta.dirname, '..');
  const { outputFiles } = await build({
    absWorkingDir: root, entryPoints: ['scripts/ui-preview.tsx'], outfile: 'preview.js',
    jsx: 'automatic', bundle: true, write: false, external: ['/study-log/*'],
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  const resources = new Map(outputFiles.map(file => [`/${path.basename(file.path)}`, file.contents]));
  const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
    <title>工作台组件</title><link rel="stylesheet" href="/preview.css">
    <div id="preview"></div><script src="/preview.js"></script></html>`;
  const server = createServer(async (request, response) => {
    const url = request.url;
    if (url === '/') return response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
    if (resources.has(url)) return response.writeHead(200, {
      'Content-Type': url.endsWith('.css') ? 'text/css' : 'text/javascript',
    }).end(resources.get(url));
    if (/^\/study-log\/fonts\/[\w-]+\.(woff2|ttf)$/.test(url)) {
      const font = await readFile(path.join(root, 'public/fonts', path.basename(url))).catch(() => null);
      if (font) return response.writeHead(200, { 'Content-Type': 'font/' + url.split('.').pop() }).end(font);
    }
    response.writeHead(404).end();
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return { url: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) console.log((await preview()).url);
