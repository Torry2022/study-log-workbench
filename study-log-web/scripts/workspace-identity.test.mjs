import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const source = await fs.readFile(new URL('../lib/workspace-identity.ts', import.meta.url), 'utf8');
function identity(fetch) {
  const exports = {};
  runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, {
    exports, URL, Headers, AbortSignal, fetch, process: { env: { WORKSPACE_IDENTITY_URL: 'http://identity.invalid' } },
    require: name => name === './config' ? { getCookieSecure: () => true } : require(name)
  });
  return exports;
}
const request = { cookies: new Map([['study_log_workspace_session', { value: 'synthetic-session' }]]) };

test('workspace sessions retain the account onboarding state and forward only the user cookie', async () => {
  const api = identity(async (url, options) => {
    assert.equal(url.href, 'http://identity.invalid/api/session');
    assert.equal(options.headers.get('Cookie'), 'JSESSIONID=synthetic-session');
    assert.equal(options.headers.has('X-Admin-Key'), false);
    return Response.json({ workspace: 'synthetic-workspace', onboardingComplete: false });
  });
  const session = await api.workspaceSession(request);
  assert.equal(session.workspace, 'synthetic-workspace');
  assert.equal(session.onboardingComplete, false);
  assert.equal(await api.workspaceIdentity(request), 'synthetic-workspace');
  assert.equal(await api.workspaceSession({ cookies: new Map() }), null);
  assert.equal(await identity(async () => new Response(null, { status: 401 })).workspaceSession(request), null);
});

test('service information exposes supplier display names without upstream connection fields', async () => {
  const api = identity(async () => Response.json({ modelProviders: ['Example Models'], endpoint: 'http://provider.invalid', encryptedKey: 'synthetic-private-value' }));
  const response = await api.workspaceServiceInformation({ cookies: new Map() });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), { modelProviders: ['Example Models'] });
  const invalid = identity(async () => Response.json({ modelProviders: [42] }));
  assert.equal((await invalid.workspaceServiceInformation(request)).status, 503);
});

test('onboarding completion uses the current account session and preserves authentication failures', async () => {
  const api = identity(async (url, options) => {
    assert.equal(url.href, 'http://identity.invalid/api/session/onboarding');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.get('Cookie'), 'JSESSIONID=synthetic-session');
    assert.equal(options.body, '{}');
    return new Response(null, { status: 200 });
  });
  assert.equal((await api.completeWorkspaceOnboarding(request)).status, 204);
  assert.equal((await identity(async () => new Response(null, { status: 401 })).completeWorkspaceOnboarding(request)).status, 401);
  assert.equal((await identity(async () => new Response(null, { status: 500 })).completeWorkspaceOnboarding(request)).status, 503);
});
