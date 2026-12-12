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

test('a dropped session read retries once within the original timeout and respects revocation', async () => {
  for (const status of [200, 401]) {
    for (const code of ['ECONNRESET', 'UND_ERR_SOCKET']) {
      const calls = [];
      const api = identity(async (url, options) => {
        calls.push(options);
        assert.equal(url.pathname, '/api/session');
        assert.equal(options.method, 'GET');
        if (calls.length === 1) throw Object.assign(new Error('fetch failed'), { cause: { code } });
        return Response.json({workspace: 'synthetic-workspace'}, { status });
      });
      assert.equal(await api.workspaceIdentity(request), status === 401 ? null : 'synthetic-workspace');
      assert.equal(calls.length, 2);
      assert.equal(calls[1].signal, calls[0].signal);
      assert.equal(calls[1].headers.get('cookie'), calls[0].headers.get('cookie'));
    }
  }
});

test('session errors stay distinct from logout and account writes are never replayed', async () => {
  let calls = 0;
  const unavailable = identity(async () => {
    calls++;
    throw Object.assign(new Error('fetch failed'), { cause: { code: 'ECONNRESET' } });
  });
  await assert.rejects(unavailable.workspaceSession(request));
  assert.equal(calls, 2);
  await assert.rejects(unavailable.workspaceLogin(request, { username: 'synthetic' }));
  assert.equal(calls, 3);
  for (const fault of [() => new Response(null, { status: 503 }), () => Response.json({}), () => { throw new Error('timed out'); }]) {
    calls = 0;
    await assert.rejects(identity(async () => { calls++; return fault(); }).workspaceSession(request));
    assert.equal(calls, 1);
  }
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

test('login failures distinguish unavailable services and rate limits from invalid credentials', async () => {
  for (const [status, message] of [[503, /服务/], [429, /频繁/], [401, /检查账号和密码/]]) {
    const api = identity(async () => new Response(null, { status }));
    for (const login of [api.workspaceLogin, api.workspaceAppLogin]) {
      const response = await login(request, {});
      assert.equal(response.status, status);
      assert.match((await response.json()).error, message);
    }
  }
  const api = identity(async () => new Response(null, { status: 503 }));
  const response = await api.workspaceLogin(request, { token: 'synthetic-invite' });
  assert.match((await response.json()).error, /登录/);
});

test('app authorization takes precedence over stale browser cookies and malformed tokens remain unauthorized', async () => {
  const token = 'a'.repeat(43);
  const cookies = new Map([...request.cookies, ['study_log_workspace_app_session', {value: token}]]);
  const api = identity(async (_url, options) => {
    assert.equal(options.headers.get('Authorization'), 'Bearer ' + token);
    assert.equal(options.headers.has('Cookie'), false);
    return Response.json({workspace:'app-workspace'});
  });
  assert.equal((await api.workspaceSession({cookies})).workspace,'app-workspace');
  const bearer = identity(async (_url,options) => {
    assert.equal(options.headers.get('Authorization'),'Bearer ' + 'b'.repeat(43));
    assert.equal(options.headers.has('Cookie'),false);
    return Response.json({workspace:'bearer-workspace'});
  });
  assert.equal((await bearer.workspaceSession({cookies,headers:new Headers({Authorization:'Bearer ' + 'b'.repeat(43)})})).workspace,'bearer-workspace');
  const invalid = identity(async (_url,options) => {
    assert.equal(options.headers.get('Authorization'),'Bearer invalid');
    assert.equal(options.headers.has('Cookie'),false);
    return new Response(null,{status:401});
  });
  assert.equal(await invalid.workspaceSession({cookies,headers:new Headers({Authorization:'invalid'})}),null);
});

test('app login creates a bounded private cookie and logout revokes that application session', async () => {
  const token='c'.repeat(43), workspace='00000000-0000-4000-8000-000000000001';
  const expiresAt=new Date(Date.now()+7*86400_000).toISOString();
  const api=identity(async (url,options) => {
    assert.equal(url.pathname,'/api/app-login');
    assert.deepEqual(JSON.parse(options.body),{username:'synthetic-account',password:'synthetic-password'});
    return Response.json({token,workspace,expiresAt});
  });
  const result=await api.workspaceAppLogin(request,{username:'synthetic-account',password:'synthetic-password',token:'unused-invitation'});
  assert.deepEqual(await result.json(),{ok:true,token,workspace,expiresAt});
  const app=result.cookies.get('study_log_workspace_app_session');
  assert.equal(app.httpOnly,true);assert.equal(app.secure,true);assert.equal(app.path,'/study-log');
  assert.ok(app.maxAge>6*86400 && app.maxAge<=7*86400);
  assert.equal(result.cookies.get('study_log_workspace_session').maxAge,0);
  const logout=identity(async (url,options) => {
    assert.equal(url.pathname,'/api/logout');
    assert.equal(options.headers.get('Authorization'),'Bearer '+token);
    return new Response(null,{status:200});
  });
  const response=await logout.workspaceLogout({cookies:new Map([['study_log_workspace_app_session',{value:token}]])});
  assert.equal(response.cookies.get('study_log_workspace_app_session').maxAge,0);
  assert.equal(response.cookies.get('study_log_workspace_session').maxAge,0);
});
