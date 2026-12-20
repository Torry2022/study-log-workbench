import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = fileURLToPath(new URL('../study-log-web/', import.meta.url));
const target = fileURLToPath(new URL('../study-log-harmony/entry/src/main/resources/rawfile/markdown/', import.meta.url));
const { build } = createRequire(join(web, 'package.json'))('esbuild');
const fromWeb = name => readFileSync(join(web, 'node_modules', name));
const assets = new Map([
  ['purify.min.js', fromWeb('dompurify/dist/purify.min.js')],
  ['katex.min.js', fromWeb('katex/dist/katex.min.js')],
  ['katex.min.css', fromWeb('katex/dist/katex.min.css')],
  ['auto-render.min.js', fromWeb('katex/dist/contrib/auto-render.min.js')],
]);

// Use the reader's loaded libraries. The upstream standalone Mermaid bundle embeds its own copies.
const result = await build({
  absWorkingDir: web,
  stdin: { contents: "import mermaid from 'mermaid'; window.mermaid = mermaid;", resolveDir: web },
  bundle: true, minify: true, write: false, format: 'iife', target: 'es2020', legalComments: 'inline',
  // Serialize multiline template literals without adding trailing whitespace to generated source.
  supported: { 'template-literal': false },
  plugins: [{
    name: 'reader-globals',
    setup(builder) {
      builder.onResolve({ filter: /^(katex|dompurify)$/ }, args => ({ path: args.path, namespace: 'reader' }));
      builder.onLoad({ namespace: 'reader', filter: /.*/ }, args => ({
        contents: args.path === 'katex' ? 'export default window.katex;' : 'export default window.DOMPurify;',
      }));
    },
  }],
});
assets.set('mermaid.min.js', result.outputFiles[0].contents);

for (const [name, bytes] of assets) {
  const path = join(target, name);
  if (readFileSync(path).equals(bytes)) continue;
  if (process.argv.includes('--check')) throw new Error('Outdated reader asset: ' + name);
  writeFileSync(path, bytes);
}
