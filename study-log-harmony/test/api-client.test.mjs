import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { activeInstance } from '../entry/src/main/ets/common/network/InstanceConfig.ts';

const cancellationSource = await readFile(new URL('../entry/src/main/ets/common/network/ReadCancellation.ets', import.meta.url), 'utf8');
const cancellationCode = ts.transpileModule(cancellationSource, { compilerOptions: { module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022 } }).outputText;
const cancellationModule = { exports: {} };
runInNewContext(cancellationCode, { module: cancellationModule, exports: cancellationModule.exports, Error });
const { ReadCancellation } = cancellationModule.exports;

async function loadEts(name, dependencies = {}) {
  const source = await readFile(new URL(`../entry/src/main/ets/common/network/${name}.ets`, import.meta.url), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  runInNewContext(code, { module, exports: module.exports, Error, SyntaxError, JSON, Date, ArrayBuffer, setTimeout, clearTimeout,
    Uint8Array,
    require(name) {
      if (name.endsWith('/diagnostics/Diagnostics')) return { diagnosticOperation: () => 'unknown', diagnostics: {
        record() {}, newFlow() {}, newRequest: () => '10000000-0000-4000-8000-000000000001', currentFlow: () => '20000000-0000-4000-8000-000000000001' } };

      if (name === '@kit.ArkTS') return { util: { TextDecoder: { create: () => {
        const decoder = new TextDecoder();
        return { decodeToString: (bytes, options) => decoder.decode(bytes, options) };
      } } } };
      if (name === '@kit.PerformanceAnalysisKit') return { hilog: { error() {} } };
      if (name === './ReadCancellation') return cancellationModule.exports;
      if (!(name in dependencies)) throw new Error(`Missing dependency: ${name}`); return dependencies[name];
    }
  });
  return module.exports;
}

test('durable task methods bind reads and actions to the captured server identity', async () => {
  const requests = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: { Request: class { constructor(...args) { this.args = args; requests.push(args); } },
      createSession: () => ({ fetch: async () => ({ statusCode: 200, toString: () => '{}' }), close() {} }) } }, './InstanceConfig': { activeInstance }
  });
  activeInstance.activate('https://tasks.example', 'tasks'); const client = new ApiClient(); client.setToken('synthetic-token');
  const id = '11111111-1111-1111-1111-111111111111';
  await client.getForInstance('/rag/tasks', id); await client.postForInstance('/rag/tasks', { question: 'synthetic' }, id); await client.deleteForInstance('/rag/tasks/task', id);
  assert.deepEqual(requests.map(value => value[1]), ['GET', 'POST', 'DELETE']);
  assert.ok(requests.every(value => value[2]['X-Study-Log-Instance'] === id && value[2].authorization === 'Bearer synthetic-token'));
});

test('owned GET cancellation stops only that request and discards a late unauthorized response', async () => {
  const pending = [], sessions = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; } },
      createSession() { const session = {
        cancelled: 0,
        fetch: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
        cancel() { session.cancelled++; }, close() {}
      }; sessions.push(session); return session; }
    } },
    './InstanceConfig': { activeInstance }
  });
  activeInstance.activate('https://cancel.example', 'cancel');
  const client = new ApiClient(); client.setToken('current-token');
  let unauthorized = 0; client.setUnauthorizedHandler(() => unauthorized++);
  const owner = new ReadCancellation();
  const old = client.get('/links?query=old', owner);
  const current = client.get('/links?query=current');
  owner.cancel(); owner.cancel();
  assert.equal(sessions[0].cancelled, 1);
  assert.equal(sessions[1].cancelled, 0);
  pending[1].resolve({ statusCode: 200, toString: () => '{"results":[]}' });
  assert.equal((await current).results.length, 0);
  pending[0].resolve({ statusCode: 401, toString: () => '{}' });
  await assert.rejects(old, /读取已取消/);
  assert.equal(unauthorized, 0);
  const alreadyCancelled = new ReadCancellation(); alreadyCancelled.cancel();
  await assert.rejects(client.get('/links?query=never', alreadyCancelled), /读取已取消/);
  assert.equal(sessions.length, 2);
});

test('native requests stay on the selected origin and ignore a late old-instance 401', async () => {
  const pending = [], requests = [], sessions = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; requests.push(this); } },
      createSession(configuration) { sessions.push(configuration); return {
        fetch: () => new Promise(resolve => pending.push(resolve)), close() {} }; }
    } },
    './InstanceConfig': { activeInstance }
  });
  const client = new ApiClient(); let expired = 0;
  client.setUnauthorizedHandler(() => expired++);
  activeInstance.activate('https://one.example', 'one'); client.setToken('first-token');
  const old = client.get('/notes');
  assert.equal(requests[0].args[0], 'https://one.example/study-log/api/notes');
  assert.equal(requests[0].args[2].authorization, 'Bearer first-token');
  assert.equal(sessions[0].requestConfiguration.transfer.autoRedirect, false);
  activeInstance.activate('https://two.example', 'two'); client.setToken('second-token');
  pending[0]({ statusCode: 401, toString: () => '{}' });
  await assert.rejects(old, /会话已切换/);
  assert.equal(expired, 0);
  assert.equal(client.getToken(), 'second-token');
  const next = client.get('/notes');
  pending[1]({ statusCode: 302, toString: () => '{}' });
  await assert.rejects(next);
  assert.equal(requests[1].args[0], 'https://two.example/study-log/api/notes');
  const previousToken = client.get('/notes');
  client.setToken('replacement-token');
  pending[2]({ statusCode: 401, toString: () => '{}' });
  await assert.rejects(previousToken, /会话已切换/);
  assert.equal(expired, 0);
  client.setToken('');
  const wrongPassword = client.post('/auth/app-login', { password: 'wrong' });
  pending[3]({ statusCode: 401, toString: () => '{"error":"密码错误"}' });
  await assert.rejects(wrongPassword, /密码错误/);
  assert.equal(expired, 0);
  client.setToken('second-token');
  const save = client.put('/logs/day', { date: '2026-09-24', content: '正文', baseVersion: 'v1' });
  assert.equal(requests[4].args[1], 'PUT');
  assert.deepEqual(JSON.parse(requests[4].args[3]),
    { date: '2026-09-24', content: '正文', baseVersion: 'v1' });
  pending[4]({ statusCode: 409, toString: () => '{"error":"日志已变化","code":"LOG_CONFLICT"}' });
  await assert.rejects(save, error => error.statusCode === 409 && error.code === 'LOG_CONFLICT');
  const remove = client.delete('/logs/day', { date: '2026-09-24', baseVersion: 'v2' });
  assert.equal(requests[5].args[1], 'DELETE');
  assert.equal(JSON.parse(requests[5].args[3]).baseVersion, 'v2');
  pending[5]({ statusCode: 200, toString: () => '{"day":{"exists":false,"version":null}}' });
  assert.equal((await remove).day.exists, false);
  const group = client.patch('/favorites', { action: 'renameGroup', groupId: 'synthetic', name: '合成分组' });
  assert.equal(requests[6].args[1], 'PATCH');
  assert.equal(JSON.parse(requests[6].args[3]).groupId, 'synthetic');
  pending[6]({ statusCode: 200, toString: () => '{"group":{"id":"synthetic"}}' });
  assert.equal((await group).group.id, 'synthetic');
  const unfavorite = client.delete('/favorites?id=synthetic');
  assert.equal(requests[7].args[1], 'DELETE');
  assert.equal(requests[7].args[3], undefined);
  pending[7]({ statusCode: 200, toString: () => '{"ok":true}' });
  assert.equal((await unfavorite).ok, true);
});

test('transport failures expose one actionable Chinese API error across request types', async () => {
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor() {} }, MultipartForm: class { constructor() {} },
      createSession() { return { fetch: () => Promise.reject(new Error("Couldn't connect to server")),
        cancel() {}, close() {} }; }
    } },
    './InstanceConfig': { activeInstance }
  });
  activeInstance.activate('https://offline.example', 'offline');
  const client = new ApiClient();
  const expected = error => error.statusCode === 0 && error.code === 'NETWORK_ERROR' &&
    error.message === '无法连接服务器，请检查网络后重试';
  await assert.rejects(client.get('/notes'), expected);
  await assert.rejects(client.download('/notes/export'), expected);
  await assert.rejects(client.postFiles('/assets/upload', [{ path: '/synthetic.png',
    name: 'synthetic.png', contentType: 'image/png' }]), expected);
  await assert.rejects(client.postStream('/rag/query', { question: 'synthetic' }, () => {}), expected);
});

test('SSE transport accepts only current instance, cancels stale streams and preserves chunks', async () => {
  const requests = [], pending = [], sessions = [];
  const { ApiClient, ApiStreamCancelledError } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; requests.push(this); } },
      createSession(configuration) { const session = {
        configuration, cancelled: false, closed: false,
        fetch: () => new Promise(resolve => pending.push(resolve)),
        cancel() { session.cancelled = true; }, close() { session.closed = true; }
      }; sessions.push(session); return session; }
    } },
    './InstanceConfig': { activeInstance }
  });
  const client = new ApiClient(); let unauthorized = 0;
  client.setUnauthorizedHandler(() => unauthorized++);
  activeInstance.activate('https://qa-one.example', 'one'); client.setToken('one-token');
  const chunks = [];
  const old = client.postStream('/rag/query', { question: 'synthetic' }, chunk => chunks.push(chunk));
  assert.equal(requests[0].args[0], 'https://qa-one.example/study-log/api/rag/query');
  assert.equal(requests[0].args[2].authorization, 'Bearer one-token');
  assert.equal(sessions[0].configuration.requestConfiguration.transfer.autoRedirect, false);
  sessions[0].configuration.requestConfiguration.tracing.httpEventsHandler.onDataReceive(
    new TextEncoder().encode('event: delta\\ndata: {"text":"A"}\\n\\n').buffer);
  assert.equal(chunks.length, 1);
  activeInstance.activate('https://qa-two.example', 'two'); client.setToken('two-token');
  assert.equal(sessions[0].cancelled, true);
  sessions[0].configuration.requestConfiguration.tracing.httpEventsHandler.onDataReceive(
    new TextEncoder().encode('stale').buffer);
  pending[0]({ statusCode: 401, toString: () => '{}' });
  await assert.rejects(old, error => error instanceof ApiStreamCancelledError);
  assert.equal(chunks.length, 1);
  assert.equal(unauthorized, 0);
  assert.equal(sessions[0].closed, true);
});

test('multipart uploads use only the active instance and reject a late response after switching', async () => {
  const requests = [], pending = [], sessions = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; requests.push(this); } },
      MultipartForm: class { constructor(fields) { this.fields = fields; } },
      createSession(configuration) { sessions.push(configuration); return {
        fetch: () => new Promise(resolve => pending.push(resolve)), close() {} }; }
    } },
    './InstanceConfig': { activeInstance }
  });
  const client = new ApiClient(); let expired = 0;
  client.setUnauthorizedHandler(() => expired++);
  activeInstance.activate('https://images-one.example', 'one'); client.setToken('one-token');
  const file = { path: '/cache/test.png', name: 'test.png', contentType: 'image/png' };
  const old = client.postFiles('/assets/upload', [file]);
  assert.equal(requests[0].args[0], 'https://images-one.example/study-log/api/assets/upload');
  assert.equal(requests[0].args[2].authorization, 'Bearer one-token');
  assert.equal(requests[0].args[3].fields.file[0].contentOrPath, file.path);
  assert.equal(sessions[0].requestConfiguration.transfer.autoRedirect, false);
  activeInstance.activate('https://images-two.example', 'two'); client.setToken('two-token');
  pending[0]({ statusCode: 401, toString: () => '{}' });
  await assert.rejects(old, /会话已切换/);
  assert.equal(expired, 0);
  const next = client.postFiles('/assets/upload', [file]);
  assert.equal(requests[1].args[0], 'https://images-two.example/study-log/api/assets/upload');
  assert.equal(requests[1].args[2].authorization, 'Bearer two-token');
  pending[1]({ statusCode: 200, toString: () => '{"assets":[{"markdown":"![image](./assets/image.png)"}]}' });
  assert.equal((await next).assets[0].markdown, '![image](./assets/image.png)');
  const noteUpload = client.postFiles('/assets/upload', [file], '2026');
  assert.equal(requests[2].args[3].fields.scope, 'notes');
  assert.equal(requests[2].args[3].fields.year, '2026');
  pending[2]({ statusCode: 200, toString: () => '{"assets":[{"markdown":"![image](../assets/notes/2026/image.png)"}]}' });
  assert.equal((await noteUpload).assets[0].markdown, '![image](../assets/notes/2026/image.png)');
});

test('export ZIP uses the current instance and does not treat binary data as JSON', async () => {
  const requests = [], pending = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; requests.push(this); } },
      createSession() { return { fetch: () => new Promise(resolve => pending.push(resolve)), close() {} }; }
    } },
    './InstanceConfig': { activeInstance }
  });
  const client = new ApiClient();
  activeInstance.activate('https://export.example', 'export'); client.setToken('export-token');
  const request = client.download('/export?scope=day&date=2026-09-24');
  assert.equal(requests[0].args[0], 'https://export.example/study-log/api/export?scope=day&date=2026-09-24');
  assert.equal(requests[0].args[2].authorization, 'Bearer export-token');
  const body = new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer;
  pending[0]({ statusCode: 200, body, toString: () => 'not JSON' });
  assert.deepEqual(Array.from(new Uint8Array(await request)), [0x50, 0x4b, 0x03, 0x04]);
});


test('owned native task events deliver UTF-8 chunks before fetch completes and isolate cancellation', async () => {
  const connections = [], requests = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: {
      Request: class { constructor(...args) { this.args = args; requests.push(args); } },
      createSession(config) { const connection = { config, cancelled: 0, closed: 0,
        fetch: () => new Promise((resolve, reject) => { connection.resolve = resolve; connection.reject = reject; }),
        cancel() { connection.cancelled++; connection.reject(Error('cancelled transport')); }, close() { connection.closed++; } };
        connections.push(connection); return connection; }
    } }, './InstanceConfig': { activeInstance }
  });
  activeInstance.activate('https://synthetic-events.example', 'events');
  const client = new ApiClient(); client.setToken('synthetic-token');
  const one = new ReadCancellation(), two = new ReadCancellation(), chunks = [];
  const first = client.getEventStreamForInstance('/rag/tasks/a/events?after=2', 'synthetic-instance', chunk => chunks.push(chunk), one);
  const firstRejected = assert.rejects(first, /cancelled|取消/);
  const second = client.getEventStreamForInstance('/rag/tasks/b/events?after=3', 'synthetic-instance', () => {}, two);
  const raw = new TextEncoder().encode('data: 流式中文\n\n');
  for (const byte of raw) connections[0].config.requestConfiguration.tracing.httpEventsHandler.onDataReceive(Uint8Array.of(byte).buffer);
  assert.equal(chunks.join(''), 'data: 流式中文\n\n');
  assert.equal(requests[0][1], 'GET'); assert.equal(requests[0][2]['X-Study-Log-Instance'], 'synthetic-instance');
  one.cancel(); await firstRejected; assert.equal(connections[0].cancelled, 1); assert.equal(connections[1].cancelled, 0);
  connections[1].resolve({ statusCode: 200 }); await second; assert.equal(connections[1].closed, 1);
});


test('native task observation rejects a stale-instance unauthorized completion without logging out current instance', async () => {
  let complete; const configurations = [];
  const { ApiClient } = await loadEts('ApiClient', {
    '@kit.RemoteCommunicationKit': { rcp: { Request: class {}, createSession(config) {
      configurations.push(config); return { fetch: () => new Promise(resolve => complete=resolve), close() {}, cancel() {} };
    } } }, './InstanceConfig': { activeInstance }
  });
  activeInstance.activate('https://old-observer.example', 'old-observer');
  const client = new ApiClient(); client.setToken('old-synthetic-token');
  let unauthorized=0, chunks=''; client.setUnauthorizedHandler(()=>unauthorized++);
  const pending=client.getEventStreamForInstance('/rag/tasks/a/events', 'old-instance', chunk=>chunks+=chunk, new ReadCancellation());
  activeInstance.activate('https://new-observer.example', 'new-observer'); client.setToken('new-synthetic-token');
  configurations[0].requestConfiguration.tracing.httpEventsHandler.onDataReceive(new TextEncoder().encode('stale').buffer);
  complete({statusCode:401}); await assert.rejects(pending,/取消/);
  assert.equal(chunks,''); assert.equal(unauthorized,0); assert.equal(client.getToken(),'new-synthetic-token');
});
