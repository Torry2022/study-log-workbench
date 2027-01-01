import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { activeInstance, normalizeInstanceOrigin, validCapabilities } from '../entry/src/main/ets/common/network/InstanceConfig.ts';

const root = new URL('../entry/src/main/ets/', import.meta.url);
async function load(file, deps = {}, extra = {}) {
  const source = await readFile(new URL(file + '.ets', root), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.CommonJS, experimentalDecorators: true } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Error, JSON, Date, Map, Uint8Array,
    Observed: value => value, ...extra,
    require(name) {
      if (name.endsWith('/diagnostics/Diagnostics')) return { diagnosticOperation: () => 'unknown', diagnostics: {
        record() {}, newFlow() {}, newRequest: () => '10000000-0000-4000-8000-000000000001', currentFlow: () => '20000000-0000-4000-8000-000000000001' } };
 assert.ok(name in deps, `Missing ${name}`); return deps[name]; } });
  return module.exports;
}
const { ReadCancellation } = await load('common/network/ReadCancellation');
const { SettingsConfirmation } = await load('app/SettingsConfirmation');

function confirmationFixture(dialogs) {
  let confirmation;
  confirmation = new SettingsConfirmation(() => dialogs.push({
    title: confirmation.title, message: confirmation.message,
    primaryButton: { action: () => confirmation.settle(false) },
    secondaryButton: { action: () => confirmation.settle(true) }
  }), () => {});
  return confirmation;
}
const { ConnectionController } = await load('app/ConnectionController', {
  '../common/network/ReadCancellation': { ReadCancellation }
});
const first = '11111111-1111-1111-1111-111111111111', second = '22222222-2222-2222-2222-222222222222';
const capabilities = id => ({ instanceId: id, apiContractVersion: 1, features:
  Object.fromEntries(['aiWriting', 'aiHighlighting', 'aiNoteExtraction', 'aiTaxonomy', 'rag'].map(key => [key, { supported: true, configured: false }])) });
const candidate = { origin: 'https://b.example', localHttp: false, token: 'synthetic-b-token', capabilities: capabilities(second) };
const input = { origin: candidate.origin, password: 'synthetic', localHttp: false };
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function controller(overrides = {}) {
  let binding = 'A', commits = 0, opened = 0, confirmations = 0;
  const actions = { binding: () => binding, check: async () => candidate,
    confirm: async () => { confirmations++; return true; },
    commit: async (_candidate, current) => { assert.ok(current()); commits++; binding = 'B'; },
    connected: () => opened++, ...overrides };
  return { data: new ConnectionController(actions), actions, binding: value => binding = value,
    stats: () => ({ commits, opened, confirmations }) };
}

test('candidate failure and rejected confirmation keep the active workspace untouched', async () => {
  const failure = controller({ check: async () => { throw Error('synthetic 401'); } });
  await failure.data.connect(input);
  assert.equal(failure.data.error, 'synthetic 401');
  assert.deepEqual(failure.stats(), { commits: 0, opened: 0, confirmations: 0 });
  const declined = controller({ confirm: async () => false });
  await declined.data.connect(input);
  assert.equal(declined.stats().commits, 0); assert.equal(declined.stats().opened, 0);
});

test('cancel ignores late success, 401/error and confirmation; no credential or workspace commit', async () => {
  for (const result of ['success', 'error', 'confirm']) {
    const late = deferred();
    const fixture = controller(result === 'confirm' ? { confirm: () => late.promise } : { check: () => late.promise });
    const work = fixture.data.connect(input);
    await Promise.resolve();
    assert.equal(fixture.data.cancel(), true);
    if (result === 'error') late.reject(Error('late 401'));
    else late.resolve(result === 'confirm' ? true : candidate);
    await work;
    assert.equal(fixture.stats().commits, 0); assert.equal(fixture.stats().opened, 0);
    assert.equal(fixture.data.error, ''); assert.equal(fixture.data.busy, false);
  }
});

test('a changed source binding invalidates the candidate; repeat submission and commit cancellation are gated', async () => {
  const late = deferred(), stale = controller({ check: () => late.promise });
  const work = stale.data.connect(input); stale.binding('expired'); late.resolve(candidate); await work;
  assert.equal(stale.stats().commits, 0);
  const commit = deferred(); let calls = 0;
  const accepted = controller({ commit: async () => { calls++; await commit.promise; } });
  const connection = accepted.data.connect(input);
  while (!accepted.data.committing) await Promise.resolve();
  await accepted.data.connect(input); assert.equal(calls, 1);
  assert.equal(accepted.data.cancel(), false);
  commit.resolve(); await connection;
  assert.equal(accepted.stats().opened, 1); assert.equal(accepted.data.busy, false);
});

for (const accounts of [false,true]) test(`candidate probe isolates ${accounts ? 'hosted account' : 'owner'} credentials, URLs and cancellation`, async () => {
  activeInstance.activate('https://a.example', first, capabilities(first));
  const binding = activeInstance.revision, requests = [];
  let returnedWorkspace=second, failure=0;
  const rcp = { Request: class { constructor(url, method, headers, body) { Object.assign(this, { url, method, headers, body }); } },
    createSession: () => ({ cancel() {}, close() {}, fetch: async request => {
      requests.push(request);
      if (request.method === 'POST' && failure) return { statusCode: failure, toString: () => '{"error":"PRIVATE_DETAIL"}' };
      const value=request.url.endsWith('/auth/me') ? {authenticated:false,accounts} : request.method === 'POST' ?
        { ok:true, token:candidate.token, expiresAt:'2099-01-01T00:00:00Z', workspace:returnedWorkspace } : capabilities(second);
      return {statusCode:200,toString:()=>JSON.stringify(value)};
    } }) };
  class ApiError extends Error { constructor(message,statusCode) { super(message);this.statusCode=statusCode; } }
  const { ConnectionProbe }=await load('common/network/ConnectionProbe', {
    '@kit.RemoteCommunicationKit':{rcp},'./ApiClient':{ApiError},'./InstanceConfig':{normalizeInstanceOrigin,validCapabilities}
  });
  const supplied={...input,...(accounts ? {username:'invited-account'} : {})};
  const result=await new ConnectionProbe().check(supplied,new ReadCancellation());
  assert.equal(result.capabilities.instanceId,second);
  assert.deepEqual(requests.map(item=>item.url),['https://b.example/study-log/api/auth/me','https://b.example/study-log/api/auth/app-login','https://b.example/study-log/api/capabilities']);
  assert.equal(requests[0].headers.authorization,undefined);
  assert.equal(requests[1].headers.authorization,undefined);
  assert.equal(requests[2].headers.authorization,`Bearer ${candidate.token}`);
  assert.deepEqual(JSON.parse(requests[1].body),accounts ? {password:input.password,username:'invited-account'} : {password:input.password});
  assert.equal(result.username,accounts ? 'invited-account' : undefined);
  assert.equal(activeInstance.origin,'https://a.example');assert.equal(activeInstance.revision,binding);
  const cancellation=new ReadCancellation();cancellation.cancel();
  await assert.rejects(new ConnectionProbe().check(supplied,cancellation),/取消/);
  assert.equal(requests.length,3);
  for (const [status, expected] of [[401, accounts ? /账号和密码/ : /密码错误/], [429, /频繁/], [503, /稍后重试/]]) {
    failure = status;
    await assert.rejects(new ConnectionProbe().check(supplied, new ReadCancellation()), error =>
      error.statusCode === status && expected.test(error.message) && !error.message.includes('PRIVATE_DETAIL'));
  }
  failure = 0;
  if (accounts) {
    await assert.rejects(new ConnectionProbe().check(input,new ReadCancellation()),/请输入账号/);
    returnedWorkspace=first;
    await assert.rejects(new ConnectionProbe().check(supplied,new ReadCancellation()),/登录响应无效/);
    assert.equal(activeInstance.revision,binding);
  }
});

async function storageFixture(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'study-log-connection-synthetic-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const files = { OpenMode: { CREATE: fs.constants.O_CREAT, READ_WRITE: fs.constants.O_RDWR, TRUNC: fs.constants.O_TRUNC },
    accessSync: fs.existsSync, readTextSync: file => fs.readFileSync(file, 'utf8'),
    openSync: (file, flags) => ({ fd: fs.openSync(file, flags) }), writeSync: fs.writeSync,
    fsyncSync: fs.fsyncSync, closeSync: file => fs.closeSync(file.fd), renameSync: fs.renameSync };
  const util = { generateRandomUUID: randomUUID, TextEncoder: class { encodeInto(raw) { return new TextEncoder().encode(raw); } } };
  const { ConnectionSelectionStore } = await load('common/storage/ConnectionSelectionStore', { '@kit.CoreFileKit': { fileIo: files }, '@kit.ArkTS': { util } });
  const values = new Map();
  const prefs = { get: async (key, fallback) => values.get(key) ?? fallback, put: async (key, value) => values.set(key, value), flush: async () => {} };
  const { InstanceStore } = await load('common/storage/InstanceStore', {
    '@kit.ArkData': { preferences: { getPreferences: async () => prefs } }, '@kit.ArkTS': { util },
    '../network/InstanceConfig': { activeInstance, normalizeInstanceOrigin }, './ConnectionSelectionStore': { ConnectionSelectionStore }
  });
  const store = new InstanceStore(); await store.initialize({ filesDir: directory });
  return { store, values, files, directory, ConnectionSelectionStore };
}

async function host(file, names, globals) {
  const source = await readFile(new URL(file + '.ets', root), 'utf8');
  const methods = names.map(name => {
    const start = source.search(new RegExp(`^  (?:private )?(?:async )?${name}\\(`, 'm'));
    assert.ok(start >= 0, name);
    const next = source.slice(start + 1).search(/^  (?:private |@|aboutTo|build\()/m);
    assert.ok(next >= 0, `${name} boundary`);
    return source.slice(start, start + next + 1);
  }).join('\n');
  const code = ts.transpileModule(`export class Host { ${methods} }`, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Error, Promise, ...globals });
  return new module.exports.Host();
}

test('a rejected startup session belongs to the login form until the workspace is connected', async () => {
  const { ApiClient, ApiError } = await load('common/network/ApiClient', {
    '@kit.ArkTS': { util: {} }, '@kit.PerformanceAnalysisKit': { hilog: { error() {} } },
    './InstanceConfig': { activeInstance }, './ReadCancellation': { ReadCancellation },
    '@kit.RemoteCommunicationKit': { rcp: { Request: class {}, createSession: () => ({
      fetch: async () => ({ statusCode: 401, toString: () => '{}' }), close() {}
    }) } }
  }, { setTimeout, clearTimeout });
  const apiClient = new ApiClient(), events = [];
  const TokenStore = { read: async () => 'saved-token', clear: async () => { events.push('clear'); } };
  const context = { setKeyboardAvoidMode() {}, getHostContext() { return {}; } };
  const page = await host('pages/Index', ['aboutToAppear', 'expireSession'], {
    apiClient, TokenStore, diagnostics: { record() {} }, KeyboardAvoidMode: { RESIZE: 1 },
    appFeedback: { attach() {} }, workspacePreferences: { initialize() {} }
  });
  Object.assign(page, { connected: false, getUIContext: () => context, registerFonts() {}, connection: { cancel() {} },
    captureDraft: async () => { events.push('capture'); }, invalidateModules() { events.push('reset'); } });
  page.aboutToAppear();
  const login = await host('app/LoginPage', ['aboutToAppear'], {
    apiClient, ApiError, TokenStore, activeInstance, loginErrorMessage: (_, fallback) => fallback,
    instanceStore: { initialize: async () => {}, connectionDeferred: async () => false,
      restore: async () => ({ origin: input.origin, namespace: first, instanceId: first, username: 'reader' }) }
  });
  Object.assign(login, { generation: 0, restoreOnAppear: true, getUIContext: () => context,
    onBackHandler() {}, onInitialReady() {} });
  await login.aboutToAppear();
  assert.equal(login.errorMessage, '登录已过期，请重新输入密码');
  assert.equal(apiClient.getToken(), '');
  assert.deepEqual(events, []);

  page.connected = true;
  apiClient.setToken('active-token');
  await assert.rejects(apiClient.get('/notes'));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(events, ['capture', 'clear', 'reset']);
  assert.equal(page.connected, false);
});

for (const file of ['app/LoginPage', 'app/components/ConnectionPanel']) {
  test(`${file} keeps the saved account and error until the address actually changes`, async () => {
    const form = await host(file, ['changeOrigin'], {});
    let cancelled = false;
    const inspection = { cancel() { cancelled = true; } };
    Object.assign(form, { origin: input.origin, username: 'reader', accounts: true });
    const login = file === 'app/LoginPage';
    if (login) Object.assign(form, { accountInspection: inspection, errorMessage: '离线' });
    else Object.assign(form, { inspection, controller: { error: '离线' } });
    const error = () => login ? form.errorMessage : form.controller.error;
    form.changeOrigin(input.origin);
    assert.equal(form.accounts, true);
    assert.equal(form.username, 'reader');
    assert.equal(error(), '离线');
    assert.equal(cancelled, false);
    form.changeOrigin('https://another.example');
    assert.equal(cancelled, true);
    assert.equal(form.accounts, false);
    assert.equal(error(), '');
  });
}

async function strictTokenFixture() {
  const assets = new Map(); let failure;
  const alias = query => new TextDecoder().decode(query.get('alias'));
  const asset = { Tag: { ALIAS: 'alias', SECRET: 'secret', RETURN_TYPE: 'return', ACCESSIBILITY: 'access', SYNC_TYPE: 'sync' },
    ReturnType: { ALL: 1 }, Accessibility: { DEVICE_FIRST_UNLOCKED: 1 }, SyncType: { NEVER: 0 }, ErrorCode: { NOT_FOUND: 24000002 },
    query: async query => assets.has(alias(query)) ? [assets.get(alias(query))] : [],
    add: async value => assets.set(alias(value), value),
    remove: async query => { if (failure) throw failure; assets.delete(alias(query)); } };
  const { TokenStore } = await load('common/storage/TokenStore', { '@kit.AssetStoreKit': { asset },
    '@kit.ArkTS': { util: { generateRandomUUID: randomUUID,
      TextEncoder: class { encodeInto(value) { return new TextEncoder().encode(value); } },
      TextDecoder: class { decodeToString(value) { return new TextDecoder().decode(value); } } } },
    '../network/InstanceConfig': { activeInstance } });
  return { TokenStore, assets, fail: value => failure = value };
}

test('explicit credential removal uses the captured alias, tolerates only native NOT_FOUND and exposes real failures', async () => {
  const f = await strictTokenFixture(); activeInstance.activate('https://a.example', first, capabilities(first));
  await f.TokenStore.write('synthetic-a'); activeInstance.activate('https://b.example', second, capabilities(second));
  await f.TokenStore.write('synthetic-b'); await f.TokenStore.removeCredentialStrict(first);
  assert.equal(f.assets.has('public-token-' + first), false); assert.equal(await f.TokenStore.read(), 'synthetic-b');
  f.fail(Object.assign(Error('synthetic missing'), { code: 24000002 })); await f.TokenStore.removeCredentialStrict(first);
  for (const code of [24000001, 24000004, 24000005]) {
    f.fail(Object.assign(Error('synthetic asset failure'), { code }));
    await assert.rejects(f.TokenStore.removeCredentialStrict(second), /凭据移除失败/);
    assert.ok(f.assets.has('public-token-' + second));
  }
});

async function disconnectFixture(t, fault = '') {
  const { store, values } = await storageFixture(t), credentials = await strictTokenFixture();
  const old = { origin: 'https://a.example', namespace: first, instanceId: first, credentialId: '33333333-3333-3333-3333-333333333333', localHttp: false };
  store.commit(old, capabilities(first)); await credentials.TokenStore.write('synthetic-a-token');
  let token = 'synthetic-a-token', binding = 'A:1', faulty = true, invalidations = 0;
  const dialogs = [], feedback = [], logs = new Map(), notes = new Map();
  const page = await host('pages/Index', ['connectionCanLeave', 'logRecoverySnapshot', 'preserveConnectionDraft', 'disconnectConnection'], {
    activeInstance, instanceStore: store, TokenStore: credentials.TokenStore,
    apiClient: { getConnectionBinding: () => binding, setToken: value => { token = value; binding += ':changed'; } },
    AlertDialog: { show: dialog => dialogs.push(dialog) }, appFeedback: { show: (message, kind) => feedback.push({ message, kind }) },
    editorDrafts: { flush() {}, write: draft => {
      if (fault === 'log-storage' && faulty) throw Error('synthetic log failure');
      logs.set(draft.scope, draft); if (fault === 'late-preservation') queueMicrotask(() => binding = 'changed-after-preservation');
    } }
  });
  Object.assign(page, { connected: true, settingsOpen: true, disconnecting: false, connectionOpen: false,
    settingsConfirmation: confirmationFixture(dialogs),
    modules: { qaDirty: true, notesDirty: true, prepareNotesConnection: () => {
      if (fault === 'notes' && faulty) throw Error('synthetic note failure'); notes.set(first, 'synthetic note');
    } },
    captureDraft: async strict => { assert.equal(strict, true); if (fault === 'snapshot' && faulty) throw Error('synthetic snapshot failure');
      return { namespace: first, text: 'synthetic log', date: '2026-01-02' }; },
    invalidateModules: () => invalidations++ });
  if (fault === 'credential') credentials.fail(Object.assign(Error('synthetic asset failure'), { code: 24000001 }));
  return { page, store, values, credentials, old, dialogs, feedback, logs, notes,
    token: () => token, invalidations: () => invalidations, binding: value => binding = value,
    recover: () => { faulty = false; credentials.fail(undefined); } };
}

test('actual disconnect protects A on draft or credential failures, then retry removes only the credential and retains address/drafts', async t => {
  for (const fault of ['snapshot', 'notes', 'log-storage', 'credential']) {
    const f = await disconnectFixture(t, fault);
    const work = f.page.disconnectConnection(); assert.equal(f.dialogs.length, 1);
    assert.match(f.dialogs[0].message, /问答编辑将放弃/); f.dialogs[0].secondaryButton.action(); await work;
    assert.equal(f.page.connected, true, fault); assert.equal(f.page.settingsOpen, true, fault);
    assert.equal(f.token(), 'synthetic-a-token', fault); assert.equal(f.invalidations(), 0, fault);
    assert.equal(await f.credentials.TokenStore.read(), 'synthetic-a-token'); assert.deepEqual(await f.store.restore(), f.old);
    assert.equal(await f.store.connectionDeferred(), false); assert.equal(f.feedback.at(-1).kind, 'error');
    f.recover(); const retry = f.page.disconnectConnection(); f.dialogs.at(-1).secondaryButton.action(); await retry;
    assert.equal(f.page.connected, false); assert.equal(f.page.restoreOnAppear, false); assert.equal(f.page.settingsOpen, false);
    assert.equal(f.credentials.assets.size, 0); assert.equal(f.token(), ''); assert.equal(activeInstance.namespace, '');
    assert.equal(f.logs.get(first).body, 'synthetic log'); assert.equal(f.notes.get(first), 'synthetic note');
    assert.deepEqual(await f.store.restore(), f.old); assert.equal(await f.store.connectionDeferred(), true);
    assert.equal(f.page.disconnecting, false); assert.equal(f.feedback.at(-1).kind, 'success');
  }
});

test('actual disconnect cancellation, busy protection and changed source do not remove credentials or unmount A', async t => {
  for (const action of ['cancel', 'busy', 'changed', 'late-preservation']) {
    const f = await disconnectFixture(t, action); if (action === 'busy') f.page.modules.qaBusy = true;
    const work = f.page.disconnectConnection();
    if (action !== 'busy') {
      if (action === 'changed') { f.binding('different-session'); f.dialogs[0].secondaryButton.action(); }
      else if (action === 'late-preservation') f.dialogs[0].secondaryButton.action();
      else f.dialogs[0].primaryButton.action();
    }
    await work; assert.equal(f.page.connected, true); assert.equal(f.token(), 'synthetic-a-token'); assert.equal(f.invalidations(), 0);
    assert.equal(await f.credentials.TokenStore.read(), 'synthetic-a-token'); assert.equal(await f.store.connectionDeferred(), false);
  }
});

test('a failed pending-choice write cannot reactivate a removed credential or claim disconnect failed while still authenticated', async t => {
  const f = await disconnectFixture(t); f.store.setConnectionDeferred = async () => { throw Error('synthetic preference failure'); };
  const work = f.page.disconnectConnection(); f.dialogs[0].secondaryButton.action(); await work;
  assert.equal(f.page.connected, false); assert.equal(f.page.restoreOnAppear, false); assert.equal(f.token(), '');
  assert.equal(f.credentials.assets.size, 0); assert.deepEqual(await f.store.restore(), f.old);
  assert.equal(f.feedback.at(-1).kind, 'warning'); assert.match(f.feedback.at(-1).message, /已断开.*选择未能保存/);
});

test('actual Index commit protects A across credential, editor, note and pointer failures; retry and same-address isolation succeed', async t => {
  for (const fault of ['credential', 'snapshot', 'notes', 'log-storage', 'rename', 'stale', 'late-preservation']) {
    const { store, values, files } = await storageFixture(t);
    const assets = new Map(), aliasOf = query => new TextDecoder().decode(query.get('alias'));
    let failCredential = false, invalidateStage = false, bindingValid = true;
    const asset = { Tag: { ALIAS: 'alias', SECRET: 'secret', RETURN_TYPE: 'return', ACCESSIBILITY: 'access', SYNC_TYPE: 'sync' },
      ReturnType: { ALL: 1 }, Accessibility: { DEVICE_FIRST_UNLOCKED: 1 }, SyncType: { NEVER: 0 },
      query: async query => assets.has(aliasOf(query)) ? [assets.get(aliasOf(query))] : [],
      remove: async query => { assets.delete(aliasOf(query)); },
      add: async attrs => { assets.set(aliasOf(attrs), attrs); if (invalidateStage) bindingValid = false;
        if (failCredential) throw Error('synthetic credential failure'); } };
    const { TokenStore } = await load('common/storage/TokenStore', {
      '@kit.AssetStoreKit': { asset }, '@kit.ArkTS': { util: { generateRandomUUID: randomUUID,
        TextEncoder: class { encodeInto(raw) { return new TextEncoder().encode(raw); } },
        TextDecoder: class { decodeToString(bytes) { return new TextDecoder().decode(bytes); } } } },
      '../network/InstanceConfig': { activeInstance }
    });
    const old = { origin: 'https://a.example', namespace: first, instanceId: first, localHttp: false };
    store.commit(old, capabilities(first));
    values.set(`instance:${old.origin}:${first}`, first);
    await TokenStore.write('synthetic-a-token');
    let token = 'synthetic-a-token', faultActive = true;
    const drafts = new Map(), noteDrafts = new Map();
    const page = await host('pages/Index', ['connectionCanLeave', 'logRecoverySnapshot', 'preserveConnectionDraft', 'commitConnection'], {
      activeInstance, instanceStore: store, TokenStore, apiClient: { setToken: value => token = value },
      editorDrafts: { flush() {}, write: draft => { if (fault === 'log-storage' && faultActive) throw Error('synthetic log storage failure');
        drafts.set(draft.scope, draft);
        if (fault === 'late-preservation' && faultActive) queueMicrotask(() => bindingValid = false);
      } }
    });
    page.modules = { qaDirty: true, notesDirty: true, prepareNotesConnection: () => {
      if (fault === 'notes' && faultActive) throw Error('synthetic note storage failure');
      noteDrafts.set(first, 'synthetic note draft');
    } };
    page.captureDraft = async strict => {
      assert.equal(strict, true);
      if (fault === 'snapshot' && faultActive) throw Error('synthetic editor failure');
      return { namespace: first, date: '2026-01-02', text: 'synthetic unsaved log', baseVersion: 'synthetic-v1' };
    };
    const rename = files.renameSync;
    if (fault === 'rename') files.renameSync = () => { throw Error('synthetic pointer failure'); };
    failCredential = fault === 'credential';
    invalidateStage = fault === 'stale';
    const revision = activeInstance.revision;
    const replacement = { ...candidate, origin: old.origin }; // Same address, different server identity.
    await assert.rejects(page.commitConnection(replacement, () => bindingValid && activeInstance.revision === revision), /synthetic|工作台已变化/);
    assert.equal(activeInstance.origin, old.origin); assert.equal(activeInstance.namespace, first);
    assert.equal(activeInstance.revision, revision); assert.equal((await store.restore()).instanceId, first);
    assert.equal(await TokenStore.read(), 'synthetic-a-token'); assert.equal(token, 'synthetic-a-token');
    assert.equal(assets.size, 1, 'failed candidate never deletes A or retains its staged token');
    assert.equal(page.modules.qaDirty, true); assert.equal(page.modules.notesDirty, true);
    faultActive = false; failCredential = false; invalidateStage = false; bindingValid = true; files.renameSync = rename;
    await page.commitConnection(replacement, () => activeInstance.revision === revision);
    assert.equal(activeInstance.capabilities.instanceId, second); assert.notEqual(activeInstance.namespace, first);
    assert.equal(await TokenStore.read(), candidate.token); assert.equal(token, candidate.token);
    assert.equal((await store.restore()).credentialId, activeInstance.credentialId);
    assert.equal(page.connected, false); assert.equal(page.replacingConnection, true);
    assert.equal(drafts.get(first).body, 'synthetic unsaved log'); assert.equal(noteDrafts.get(first), 'synthetic note draft');
    assert.equal(assets.size, 1, 'successful commit retires only the captured old credential');
    assert.equal((await store.prepare(old.origin, capabilities(first), false)).namespace, first);
  }
});

test('actual confirmation reports same-address identity changes and does not discard any draft before a decision', async () => {
  activeInstance.activate('https://a.example', first, capabilities(first));
  const dialogs = [];
  const page = await host('pages/Index', ['connectionCanLeave', 'confirmConnection'], {
    activeInstance, AlertDialog: { show: options => dialogs.push(options) }
  });
  page.settingsConfirmation = confirmationFixture(dialogs);
  page.modules = { qaDirty: true, notesDirty: true };
  const result = page.confirmConnection({ ...candidate, origin: activeInstance.origin });
  assert.equal(dialogs[0].title, '工作台身份已变化'); assert.match(dialogs[0].message, /问答编辑将放弃/);
  assert.match(dialogs[0].message, /原草稿不会带入/);
  assert.equal(page.modules.qaDirty, true); assert.equal(page.modules.notesDirty, true);
  dialogs[0].primaryButton.action(); assert.equal(await result, false);
  const accepted = page.confirmConnection(candidate);
  dialogs[1].secondaryButton.action(); assert.equal(await accepted, true);
  assert.equal(page.modules.qaDirty, true); assert.equal(page.modules.notesDirty, true);
  page.modules.taxonomyDirty = true;
  assert.throws(() => page.confirmConnection(candidate), /先保存或放弃分类修改/);
});

test('actual log snapshot fails strictly for connection but keeps expiry fallback; notes unload flushes the captured draft', async () => {
  activeInstance.activate('https://a.example', first, capabilities(first));
  const log = await host('features/logs/LogsReaderPage', ['captureDraft'], { activeInstance });
  log.documents = {}; log.editorReady = true;
  log.session = { selectedDate: '2026-01-02', text: 'last observed', baseline: 'saved', baseVersion: 'v1', isDirty: () => true, needsDraft: text => text !== 'saved' };
  log.editor = { command: async () => { throw Error('synthetic snapshot error'); } };
  await assert.rejects(log.captureDraft(true), /snapshot error/);
  assert.equal((await log.captureDraft()).text, 'last observed');
  log.editor.command = async () => ({ documentKey: 'different', text: 'wrong document' });
  await assert.rejects(log.captureDraft(true), /日志已变化/);
  const writes = [];
  let flushes = 0;
  const notes = await host('features/notes/NotesPage', ['preserveConnectionDraft', 'recoverySnapshot', 'aboutToDisappear'], {
    activeInstance, editorDrafts: { write: draft => writes.push(draft), flush: () => flushes++ }
  });
  Object.assign(notes, { draftNamespace: first, noteEditor: { editing: true, baseline: 'saved', revision: 0,
    draft: namespace => ({ namespace, clientId: first, title: '', body: 'synthetic note' }) },
    editorValue: () => 'synthetic note', data: { dispose() {} }, resultChanges: { reset() {} }, resultSurface: { clear() {} } });
  notes.preserveConnectionDraft();
  activeInstance.activate('https://b.example', second, capabilities(second));
  notes.aboutToDisappear();
  assert.deepEqual(writes.map(item => item.scope), [first]);
  assert.equal(flushes, 2);
  assert.throws(() => notes.preserveConnectionDraft(), /工作台已变化/);
});

test('disposing the actual controller invalidates a delayed credential-stage continuation', async () => {
  const staged = deferred(); let activated = false;
  const fixture = controller({ commit: async (_candidate, current) => { await staged.promise; if (current()) activated = true; } });
  const work = fixture.data.connect(input);
  while (!fixture.data.committing) await Promise.resolve();
  fixture.data.dispose(); staged.resolve(); await work;
  assert.equal(activated, false); assert.equal(fixture.stats().opened, 0);
});

test('actual connection completion waits for the old workspace unmount frame and never restores a superseded session', async () => {
  for (const superseded of [false, true]) {
    activeInstance.activate(candidate.origin, second, candidate.capabilities);
    const frames = []; let opened = 0, binding = 'committed-B';
    const page = await host('pages/Index', ['createConnectionController'], {
      activeInstance, apiClient: { getConnectionBinding: () => binding },
      ConnectionProbe: class {}, ConnectionController: class { constructor(actions) { this.actions = actions; } },
      FrameAction: class { constructor(action) { this.action = action; } }
    });
    page.connectionOpen = true; page.replacingConnection = true; page.connected = false;
    page.getUIContext = () => ({ postFrameCallback: frame => frames.push(frame.action) });
    page.connectedTo = async () => { opened++; page.connected = true; };
    const finished = page.createConnectionController().actions.connected();
    assert.equal(frames.length, 1); assert.equal(opened, 0); assert.equal(page.connected, false);
    if (superseded) binding = 'expired';
    frames.shift()(); await finished;
    assert.equal(opened, superseded ? 0 : 1);
    assert.equal(page.connectionOpen, false); assert.equal(page.replacingConnection, false);
  }
});

test('the real selection store preserves A through prepare/write/rename failures and restores B only after commit', async t => {
  const { store, values, files, directory } = await storageFixture(t);
  const old = { origin: 'https://a.example', namespace: first, instanceId: first, localHttp: false };
  values.set('current', JSON.stringify(old));
  assert.equal((await store.restore()).namespace, first); // Upgrade fallback, not a destructive migration.
  activeInstance.activate(old.origin, old.namespace, capabilities(first)); const revision = activeInstance.revision;
  const prepared = await store.prepare(candidate.origin, candidate.capabilities, false);
  assert.equal(activeInstance.revision, revision); assert.equal((await store.restore()).origin, old.origin);
  store.commit(old, capabilities(first));
  const rename = files.renameSync;
  files.renameSync = () => { throw Error('synthetic rename failure'); };
  assert.throws(() => store.commit(prepared, candidate.capabilities), /rename failure/);
  assert.equal(activeInstance.origin, old.origin); assert.equal((await store.restore()).namespace, first);
  files.renameSync = rename;
  const write = files.writeSync; files.writeSync = () => 0;
  assert.throws(() => store.commit(prepared, candidate.capabilities), /写入不完整/);
  assert.equal((await store.restore()).origin, old.origin); files.writeSync = write;
  prepared.credentialId = second;
  store.commit(prepared, candidate.capabilities);
  assert.equal(activeInstance.origin, candidate.origin); assert.equal(activeInstance.credentialId, second);
  const restored = await store.restore(); assert.equal(restored.instanceId, second); assert.equal(restored.credentialId, second);
  const raw = fs.readFileSync(path.join(directory, 'public-current-connection.json'), 'utf8');
  assert.ok(!raw.includes(candidate.token)); assert.ok(!raw.includes(input.password));
});

test('source panel wiring keeps A mounted, protects drafts before commit and routes Escape through cancellation', async () => {
  const index = await readFile(new URL('pages/Index.ets', root), 'utf8');
  const start = index.indexOf('    commands.changeServer = '), end = index.indexOf('    commands.refreshNavigation', start);
  assert.ok(start >= 0 && end > start);
  const open = index.slice(start, end);
  assert.match(open, /connectionOpen = true/); assert.doesNotMatch(open, /setToken|activate|confirmQaLeave|confirmNotesLeave|confirmLogLeave/);
  const commitStart = index.indexOf('  private async commitConnection('), commitEnd = index.indexOf('  private updateBreakpoint(', commitStart);
  assert.ok(commitStart >= 0 && commitEnd > commitStart);
  const commit = index.slice(commitStart, commitEnd);
  assert.ok(commit.indexOf('await this.preserveConnectionDraft(current)') < commit.indexOf('instanceStore.commit('));
  const preservationStart = index.indexOf('  private async preserveConnectionDraft(');
  const preservationEnd = index.indexOf('  private async disconnectConnection(', preservationStart);
  assert.ok(preservationStart >= 0 && preservationEnd > preservationStart);
  const preservation = index.slice(preservationStart, preservationEnd);
  assert.match(preservation, /await this.captureDraft\(true\)/);
  assert.ok(preservation.indexOf('prepareNotesConnection?.()') < preservation.indexOf('editorDrafts.write(this.logRecoverySnapshot(draft))'));
  assert.match(commit, /if \(credentialId && !committed\) await TokenStore.removeCredential\(credentialId\)/);
  assert.match(commit, /this\.replacingConnection = true;\s*this\.connected = false;/);
  assert.match(index, /else if \(!this\.replacingConnection\) \{\s*LoginPage\(/);
  assert.match(index, /if \(capabilities\) await this\.connectedTo\(activeInstance\.origin, capabilities\)/);
  assert.match(index, /if \(this.connectionOpen\) \{ this.closeConnection\(\); return true; \}/);
  const notes = await readFile(new URL('features/notes/NotesPage.ets', root), 'utf8');
  const leaveStart = notes.indexOf('  aboutToDisappear()'), leaveEnd = notes.indexOf('  private localTimestamp(', leaveStart);
  assert.ok(leaveStart >= 0 && leaveEnd > leaveStart);
  assert.match(notes.slice(leaveStart, leaveEnd), /editorDrafts\.flush\(\)/);
  assert.doesNotMatch(notes.slice(leaveStart, leaveEnd), /noteEditor\.draft\(activeInstance\.namespace\)/);
});


test('disconnected desktop menus expose usable common actions and keep document commands disabled', async () => {
  class DesktopMenuEntry {
    constructor(id, label, enabled = true, checked = false, shortcut = '') { Object.assign(this, { id, label, enabled, checked, shortcut }); }
  }
  const focus = [];
  const page = await host('pages/Index', ['windowMenuEntries', 'executeWindowMenu'], { DesktopMenuEntry,
    focusControl: { requestFocus: id => focus.push(id) } });
  Object.assign(page, { connected: false, themePreference: 'system',
    desktopCommands: { entries: () => { throw Error('document page is not mounted'); } } });
  assert.equal(page.windowMenuEntries('文件')[0].id, 'connect');
  assert.equal(page.windowMenuEntries('文件')[0].enabled, true);
  assert.equal(page.windowMenuEntries('编辑').find(item => item.id === 'settings').enabled, true);
  assert.equal(page.windowMenuEntries('编辑').find(item => item.id === 'undo').enabled, false);
  assert.equal(page.windowMenuEntries('视图').find(item => item.id === 'theme_system').checked, true);
  assert.equal(page.windowMenuEntries('帮助')[0].enabled, true);
  page.executeWindowMenu('connect');
  assert.deepEqual(focus, ['login_origin_input']);
  assert.equal(page.windowMenuEntries('文件')[0].enabled, true);
});

test('settings Back cancels connection editing; Close cancels and closes the entire settings surface', async () => {
  const page = await host('app/components/SettingsPanel', ['requestBack', 'requestClose'], {});
  let cancelled = 0, closed = 0;
  Object.assign(page, { changingConnection: true, connection: { committing: false },
    onCancelConnection: () => cancelled++, onClose: () => closed++ });
  page.requestBack(); assert.equal(cancelled, 1); assert.equal(closed, 0);
  page.requestClose(); assert.equal(cancelled, 2); assert.equal(closed, 1);
  page.connection.committing = true; page.requestClose();
  assert.equal(cancelled, 2); assert.equal(closed, 1);
});
