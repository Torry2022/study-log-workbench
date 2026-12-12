import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadPlatformAi } from './platform-ai-fixture.mjs';

async function fixture() {
  const active = { namespace: randomUUID(), capabilities: { instanceId: randomUUID(), authentication: { accounts: true } } };
  const receipts = new Map(), model = randomUUID(); let binding = 'A', mode = 'done', modelReads = 0, submitted = [];
  const storage = { readAiOperation: async (namespace, path) => receipts.get(namespace + path) || '', writeAiOperation: async (namespace, path, raw) => { receipts.set(namespace + path, raw); } };
  const transport = { getConnectionBinding: () => binding,
    get: async () => { modelReads++; return { models: [{ id: model, name: '合成模型' }], remainingMicroCny: 100000 }; },
    postAiForInstance: async (path, body, instance, headers) => {
      submitted.push({ path, body, instance, headers });
      if (mode === 'lost') throw new Error('Synthetic response lost');
      return { operation: { id: headers.id, modelId: headers.model, state: mode === 'wait' ? 'running' : 'completed', result: { result: { content: body.material } }, error: null } };
    },
    getForInstance: async () => { throw new Error('Synthetic read failure'); },
    postForInstance: async path => { submitted.push({ cancel: path, binding }); return {}; }
  };
  const Controller = await loadPlatformAi(active, storage);
  const controller = new Controller(transport); await controller.load();
  return { controller, Controller, storage, transport, active, receipts, model, submitted, mode: value => { mode = value; }, switch: () => { binding = 'B'; active.namespace = randomUUID(); active.capabilities.instanceId = randomUUID(); }, modelReads: () => modelReads };
}

test('native hosted operations retain their identity after a lost response and process restart, then clear it after a confirmed result', async () => {
  const f = await fixture(); f.mode('lost');
  await assert.rejects(f.controller.request('/ai/generate', { material: 'Synthetic A' }), /lost/);
  const first = f.submitted[0]; assert.equal(first.headers.model, f.model);
  const reopened = new f.Controller(f.transport); await reopened.load(); f.mode('done');
  const result = await reopened.request('/ai/generate', { material: 'Synthetic A' });
  assert.equal(result.result.content, 'Synthetic A'); assert.equal(f.submitted[1].headers.id, first.headers.id);
  await reopened.load(); await reopened.request('/ai/generate', { material: 'Synthetic A' });
  assert.notEqual(f.submitted[2].headers.id, first.headers.id);
  f.switch(); const other = new f.Controller(f.transport); await other.load(); await other.request('/ai/generate', { material: 'Synthetic A' });
  assert.notEqual(f.submitted[3].headers.id, first.headers.id);
});

test('native platform picker blocks unavailable models and quotas without posting', async () => {
  const f = await fixture();
  f.controller.remaining = 0; await assert.rejects(f.controller.request('/ai/generate', {}), /额度/);
  f.controller.remaining = 100; f.controller.models = []; await assert.rejects(f.controller.request('/ai/generate', {}), /模型/);
  f.controller.models = [{ id: f.model, name: 'M' }]; f.controller.selected = randomUUID();
  await assert.rejects(f.controller.request('/ai/generate', {}), /模型/); assert.equal(f.submitted.length, 0);
});

test('native account switching discards late results and never sends cancellation into the next account', async () => {
  const f = await fixture(); let finish;
  f.transport.postAiForInstance = (_path, _body, _instance, headers) => new Promise(resolve => { finish = () => resolve({ operation: { id: headers.id, modelId: headers.model, state: 'completed', result: { content: 'A private' } } }); });
  const pending = f.controller.request('/ai/generate', { material: 'Synthetic A' });
  while (!finish) await new Promise(resolve => setTimeout(resolve, 1));
  f.switch(); f.controller.cancel(); finish();
  await assert.rejects(pending, /会话已切换|取消/); assert.equal(f.submitted.length, 0);
  assert.ok([...f.receipts.values()].some(Boolean));
});

test('native cancellation targets the original operation and the original instance', async () => {
  const f = await fixture(); f.mode('wait');
  const result = f.controller.request('/ai/generate', { material: 'Synthetic A' });
  while (!f.submitted.length) await new Promise(resolve => setTimeout(resolve, 1));
  f.controller.cancel(); await assert.rejects(result, /取消/);
  assert.equal(f.submitted[1].cancel, '/ai/operations/' + f.submitted[0].headers.id + '/cancel');
});

test('owner servers retain their synchronous native AI contract', async () => {
  const active = { namespace: 'owner' }; const Controller = await loadPlatformAi(active);
  const c = new Controller({ post: async (path, body) => ({ path, body }) });
  assert.equal(c.hosted, false); assert.equal((await c.request('/ai/generate', { material: 'Owner' })).body.material, 'Owner');
});

test('platform operations respect model-specific credit limits before submission',async()=>{
  const {controller,transport,model}=await fixture();
  const other=randomUUID();
  transport.get=async()=>({models:[{id:model,name:'模型 A',blocked:'site'},{id:other,name:'模型 B'}],remainingMicroCny:10});
  await controller.load();
  assert.match(controller.issue(),/服务额度/);
  controller.selected='';await controller.load();
  assert.equal(controller.selected,other);
  assert.equal(controller.issue(),'');
});

test('model refresh does not silently switch an operation after failure or removal', async () => {
  const { controller, transport, model, submitted } = await fixture();
  const a = { id: randomUUID(), name: '模型 A' }, b = { id: model, name: '模型 B' };
  transport.get = async () => { throw Error('offline'); };
  await controller.load();
  await assert.rejects(controller.request('/ai/generate', { material: '合成输入' }), /读取/);
  transport.get = async () => ({ models: [a,b], remainingMicroCny: 100000 });
  await controller.load();
  assert.equal(controller.selected, b.id);
  transport.get = async () => ({ models: [a], remainingMicroCny: 100000 });
  await controller.load();
  await controller.load();
  await assert.rejects(controller.request('/ai/generate', { material: '合成输入' }), /重新选择/);
  assert.equal(submitted.length, 0);
  controller.selected = a.id;
  assert.equal(controller.issue(), '');
});
