import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { requestAiOperation } from '../lib/client-ai-operation.ts';
import { setClientWorkspace } from '../lib/client-workspace.ts';
import { cancelWorkspaceRequests } from '../lib/client-http.ts';

test('web AI retries preserve operation identity and model per workspace, while completed actions get a new identity', async t => {
  const previous = { fetch: globalThis.fetch, localStorage: globalThis.localStorage, window: globalThis.window };
  const storage = new Map(); globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) };
  globalThis.window = { dispatchEvent() {} };
  t.after(() => { Object.assign(globalThis, previous); setClientWorkspace(''); cancelWorkspaceRequests(); });
  const model = randomUUID(), a = randomUUID(), b = randomUUID(), path = '/api/ai/generate'; let mode = 'lost'; const posts = [];
  globalThis.fetch = async (_url, options) => {
    posts.push({ headers: options.headers, body: options.body });
    if (mode === 'lost') throw new Error('Synthetic response lost');
    if (mode === 'owner') return Response.json({ result: { content: 'Owner result' } });
    return Response.json({ operation: { id: options.headers.get('X-Study-Log-Operation-Id'), modelId: options.headers.get('X-Study-Log-Model'), state: 'completed', result: { content: 'Synthetic result' } } });
  };
  const request = () => requestAiOperation(path, { material: 'Synthetic A' }, model, new AbortController().signal);
  setClientWorkspace(a); await assert.rejects(request(), /lost/); const id = posts[0].headers.get('X-Study-Log-Operation-Id');
  assert.ok([...storage.values()].every(value => !value.includes('Synthetic A')));
  mode = 'done'; assert.equal((await request()).content, 'Synthetic result'); assert.equal(posts[1].headers.get('X-Study-Log-Operation-Id'), id);
  await request(); assert.notEqual(posts[2].headers.get('X-Study-Log-Operation-Id'), id);
  setClientWorkspace(b); await request(); assert.equal(posts[3].headers.get('X-Study-Log-Workspace'), b); assert.notEqual(posts[3].headers.get('X-Study-Log-Operation-Id'), id);
  mode = 'owner'; setClientWorkspace('');
  assert.equal((await requestAiOperation(path, {}, undefined, new AbortController().signal)).result.content, 'Owner result');
  assert.equal(posts[4].headers.has('X-Study-Log-Operation-Id'), false);
});

test('changing web accounts aborts observation and keeps the old receipt without cancelling the next account', async t => {
  const previous = { fetch: globalThis.fetch, localStorage: globalThis.localStorage, window: globalThis.window };
  const storage = new Map(); globalThis.localStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }; globalThis.window = { dispatchEvent() {} };
  t.after(() => { Object.assign(globalThis, previous); setClientWorkspace(''); cancelWorkspaceRequests(); });
  let finish, calls = 0;
  globalThis.fetch = async (_url, options) => { calls++; return await new Promise(resolve => { finish = () => resolve(Response.json({ operation: {
    id: options.headers.get('X-Study-Log-Operation-Id'), modelId: options.headers.get('X-Study-Log-Model'), state: 'completed', result: { content: 'A private' }
  } })); }); };
  setClientWorkspace(randomUUID()); const controller = new AbortController();
  const pending = requestAiOperation('/api/ai/generate', { material: 'A' }, randomUUID(), controller.signal);
  for (let index = 0; !finish && index < 100; index++) await new Promise(resolve => setTimeout(resolve, 1));
  assert.ok(finish); cancelWorkspaceRequests(); setClientWorkspace(randomUUID()); controller.abort(); finish();
  await assert.rejects(pending); assert.equal(calls, 1); assert.equal(storage.size, 1);
});
