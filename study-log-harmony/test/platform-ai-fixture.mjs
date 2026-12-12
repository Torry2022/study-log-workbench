import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { randomUUID, createHash } from 'node:crypto';
import ts from 'typescript';

export class TestApiError extends Error { constructor(message, statusCode, code = '') { super(message); this.statusCode = statusCode; this.code = code; } }
export async function loadPlatformAi(activeInstance = { namespace: 'owner' }, storage = {}, ApiError = TestApiError) {
  const load = async (relative, dependencies) => {
    const source = await readFile(new URL(relative, import.meta.url), 'utf8');
    const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, experimentalDecorators: true } }).outputText;
    const module = { exports: {} };
    runInNewContext(code, { module, exports: module.exports, Observed: value => value, Error, setTimeout, clearTimeout,
      require(name) { if (name in dependencies) return dependencies[name]; throw new Error('Unexpected dependency ' + name); } });
    return module.exports;
  };
  const { ReadCancellation } = await load('../entry/src/main/ets/common/network/ReadCancellation.ets', {});
  return (await load('../entry/src/main/ets/common/network/PlatformAiController.ets', {
    '@kit.ArkTS': { util: { generateRandomUUID: randomUUID, TextEncoder: class { encodeInto(value) { return new TextEncoder().encode(value); } } } },
    '@kit.CryptoArchitectureKit': { cryptoFramework: { createMd: () => { const hash = createHash('sha256'); return {
      update: async ({ data }) => { hash.update(data); }, digest: async () => ({ data: new Uint8Array(hash.digest()) })
    }; } } },
    './PlatformModelAccess': await load('../entry/src/main/ets/common/network/PlatformModelAccess.ets', {}),
    './ApiClient': { ApiError }, './InstanceConfig': { activeInstance }, './ReadCancellation': { ReadCancellation }, '../storage/InstanceStore': { instanceStore: storage }
  })).PlatformAiController;
}
