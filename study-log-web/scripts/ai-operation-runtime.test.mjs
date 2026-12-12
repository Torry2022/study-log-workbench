import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { AiOperationStore } from '../lib/ai-operation-store.ts';
import { AiOperationRuntime, aiOperationUsageId } from '../lib/ai-operation-runtime.ts';

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'workbench-ai-operations-'));
  const runtimes = [];
  t.after(async () => { for (const runtime of runtimes) await runtime.stop(); assert.equal(path.dirname(root), path.resolve(os.tmpdir())); await fs.rm(root, { recursive: true, force: true }); });
  const space = async () => { const directory = path.join(root, randomUUID()); await fs.mkdir(directory); return directory; };
  const runtime = (directory, execution) => { const value = new AiOperationRuntime(directory, execution); runtimes.push(value); return value; };
  return { root, space, runtime, runtimes };
}
const wait = async (read, accept, timeout = 3000) => {
  const deadline = performance.now() + timeout;
  do {
    const value = read();
    if (accept(value)) return value;
    await new Promise(resolve => setTimeout(resolve, 10));
  } while (performance.now() < deadline);
  assert.fail('Operation did not reach expected state');
};
const model = randomUUID();
const execution = overrides => ({ reserve: async () => ({ model: 'Synthetic model', apiKey: 'test', baseUrl: 'http://127.0.0.1' }), run: async record => ({ result: record.input }), settle: async () => {}, ...overrides });

test('operation identity separates workspaces, rejects changed inputs and reuses persisted results without another call', async t => {
  const f = await fixture(t), a = await f.space(), b = await f.space(), id = randomUUID(); let calls = 0;
  const first = f.runtime(a, execution({ run: async record => { calls++; return { result: record.input }; } }));
  first.create(id, 'generate', model, { material: 'A synthetic material' });
  await wait(() => first.get(id), value => value.state === 'completed');
  assert.equal(first.create(id, 'generate', model, { material: 'A synthetic material' }).state, 'completed');
  assert.throws(() => first.create(id, 'generate', model, { material: 'Changed material' }), { code: 'AI_OPERATION_CONFLICT' });
  assert.throws(() => first.create(id, 'notes', model, { material: 'A synthetic material' }), { code: 'AI_OPERATION_CONFLICT' });
  assert.throws(() => first.create(id, 'generate', randomUUID(), { material: 'A synthetic material' }), { code: 'AI_OPERATION_CONFLICT' });
  assert.equal(calls, 1);
  assert.equal(first.store.get(id).input, null, 'terminal records discard the duplicate source payload');
  assert.equal('owner' in first.get(id), false);
  const second = f.runtime(b, execution());
  assert.throws(() => second.get(id), { status: 404 });
  second.create(id, 'generate', model, { material: 'B synthetic material' });
  await wait(() => second.get(id), value => value.state === 'completed');
  assert.equal(second.get(id).result.result.material, 'B synthetic material');
  await first.stop(); f.runtimes.splice(f.runtimes.indexOf(first), 1);
  const reopened = f.runtime(a, execution({ run: async () => assert.fail('replayed a completed generation') }));
  assert.equal(reopened.create(id, 'generate', model, { material: 'A synthetic material' }).result.result.material, 'A synthetic material');
  assert.notEqual(aiOperationUsageId(id), id, 'question and operation receipts have distinct identities');
});

test('lost result connection does not abort execution; failed settlement retries while the completed result remains readable', async t => {
  const f = await fixture(t), root = await f.space(), id = randomUUID(); let finish, failSettlement = true, settlements = 0, calls = 0;
  const runtime = f.runtime(root, execution({ run: async () => { calls++; return await new Promise(resolve => { finish = resolve; }); },
    settle: async () => { settlements++; if (failSettlement) throw new Error('synthetic unavailable'); } }));
  runtime.create(id, 'highlights', model, { content: 'Synthetic text' });
  await wait(() => Boolean(finish), Boolean);
  runtime.create(id, 'highlights', model, { content: 'Synthetic text' });
  finish({ result: { content: '**Synthetic** text' } });
  await wait(() => runtime.get(id), value => value.state === 'completed');
  await wait(() => settlements, value => value > 0);
  assert.equal(runtime.get(id).result.result.content, '**Synthetic** text');
  assert.equal(runtime.store.get(id).settlementPending, true);
  failSettlement = false;
  // Allow for the settlement backoff and the next worker poll.
  await wait(() => runtime.store.get(id), value => !value.settlementPending, 5000);
  assert.equal(calls, 1);
});

test('cross-process cancellation is observed before completion and releases the receipt after execution stops', async t => {
  const f = await fixture(t), root = await f.space(), id = randomUUID(), queued = randomUUID(); let started = false, stopped = false;
  const runtime = f.runtime(root, execution({ run: async (_record, _config, signal) => { started = true; await new Promise((resolve, reject) => signal.addEventListener('abort', () => { stopped = true; reject(signal.reason); }, { once: true })); },
    settle: async target => { if (target === aiOperationUsageId(id)) assert.equal(stopped, true); } }));
  runtime.create(id, 'generate', model, { text: 'A' }); await wait(() => started, Boolean);
  runtime.create(queued, 'generate', model, { text: 'Queued' });
  const otherProcess = new AiOperationStore(root); otherProcess.cancel(id); otherProcess.cancel(queued); otherProcess.close();
  await wait(() => runtime.get(id), value => value.state === 'cancelled');
  await wait(() => runtime.get(queued), value => value.state === 'cancelled');
});

test('restart interrupts an orphan without repeating its model call and preserves queued work and terminal receipts', async t => {
  const f = await fixture(t), root = await f.space(), orphan = randomUUID(), queued = randomUUID(), done = randomUUID();
  const store = new AiOperationStore(root);
  store.create(orphan, 'notes', model, { text: 'Previously started' }); store.claim(orphan, '2147483647:dead');
  store.create(queued, 'generate', model, { text: 'Queued material' });
  store.create(done, 'generate', model, { text: 'Done material' }); store.finish(done, 'completed', { result: 'Saved result' }, null); store.close();
  let calls = 0;
  const runtime = f.runtime(root, execution({ run: async record => { calls++; assert.equal(record.id, queued); return { result: record.input }; } })); runtime.start();
  await wait(() => runtime.get(orphan), value => value.state === 'failed');
  assert.equal(runtime.get(orphan).error.code, 'AI_OPERATION_INTERRUPTED');
  await wait(() => runtime.get(queued), value => value.state === 'completed');
  assert.equal(runtime.get(done).result.result, 'Saved result'); assert.equal(calls, 1);
});

test('quota rejection is returned without exposing transport details or running the feature', async t => {
  const f = await fixture(t), root = await f.space(), id = randomUUID();
  const runtime = f.runtime(root, execution({ reserve: async () => { throw Object.assign(new Error('本月剩余额度不足'), { code: 'RAG_BUDGET_EXHAUSTED' }); }, run: async () => assert.fail('generation after quota denial') }));
  runtime.create(id, 'generate', model, { material: 'Synthetic' });
  const result = await wait(() => runtime.get(id), value => value.state === 'failed');
  assert.equal(result.error.code, 'AI_BUDGET_EXHAUSTED'); assert.equal(result.error.status, 429);
});

test('operation database rejects linked roots and database aliases', async t => {
  const f = await fixture(t), root = await f.space();
  const store = new AiOperationStore(root); store.close();
  const linked = path.join(f.root, 'alias'); await fs.symlink(root, linked, process.platform === 'win32' ? 'junction' : 'dir');
  assert.throws(() => new AiOperationStore(linked), /Unsafe/);
  const alias = path.join(f.root, 'hardlink'); await fs.link(path.join(root, 'state', 'ai-operations.sqlite'), alias);
  assert.throws(() => new AiOperationStore(root), /Unsafe/);
});
