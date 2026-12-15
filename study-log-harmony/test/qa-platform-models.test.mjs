import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { loadQaTasks, qaView, fixture } from './qa-task-fixture.mjs';

test('platform grants and quota gate new questions while preserving the draft and owner behavior',async()=>{
  const {QaSessionController}=await loadQaTasks();
  const a={id:randomUUID(),name:'模型 A'},b={id:randomUUID(),name:'模型 B'};
  let access={models:[a,b],remainingMicroCny:5_000_000},failed=false,reads=0;
  const controller=new QaSessionController({get:async path=>{reads++;assert.equal(path,'/rag/models');if(failed)throw Error('offline');return access;}},qaView());
  await controller.loadPlatformModels();assert.equal(reads,0);assert.equal(controller.canSendModel(),true);
  controller.platformAccounts=true;controller.question='保留的合成草稿';
  await controller.loadPlatformModels();assert.equal(controller.platformModelId,a.id);assert.equal(controller.canSendModel(),true);
  controller.platformModelId=b.id;await controller.loadPlatformModels();assert.equal(controller.platformModelId,b.id);
  access={models:[{...a,blocked:'member'},{...b,blocked:'site'}],remainingMicroCny:1};
  await controller.loadPlatformModels();assert.match(controller.platformIssue(),/服务额度/);
  controller.platformModelId=a.id;assert.match(controller.platformIssue(),/剩余额度/);
  access={models:[a],remainingMicroCny:0};await controller.loadPlatformModels();
  assert.equal(controller.platformModelId,a.id);assert.equal(controller.canSendModel(),false);
  await controller.sendTask();assert.equal(controller.question,'保留的合成草稿');
  failed=true;await controller.loadPlatformModels();assert.match(controller.platformError,/读取模型与额度失败/);assert.equal(controller.canSendModel(),false);
  failed=false;access={models:[],remainingMicroCny:5_000_000};await controller.loadPlatformModels();assert.equal(controller.platformModelId,'');assert.equal(controller.canSendModel(),false);
  controller.dispose();
});

test('late model responses and disposed pages cannot overwrite a newer directory',async()=>{
  const {QaSessionController}=await loadQaTasks();let resolve;
  const current={id:randomUUID(),name:'当前模型'};
  let calls=0;
  const controller=new QaSessionController({get:async()=>++calls===1 ? new Promise(done=>resolve=done) : {models:[current],remainingMicroCny:3_000_000}},qaView());
  controller.platformAccounts=true;
  const old=controller.loadPlatformModels();await controller.loadPlatformModels();
  resolve({models:[{id:randomUUID(),name:'旧模型'}],remainingMicroCny:0});await old;
  assert.equal(controller.platformModelId,current.id);assert.equal(controller.platformRemaining,3_000_000);
  controller.dispose();await controller.loadPlatformModels();assert.equal(calls,2);
});

test('uncertain submissions and cancellation retain the captured model through client restart',async t=>{
  const f=await fixture();await f.client.connect();
  const modelId=randomUUID(),laterModel=randomUUID();
  const originalGet=f.transport.get,post=f.transport.postForInstance;
  f.transport.get=async path=>path==='/rag/models' ? {models:[{id:modelId,name:'模型 A'},{id:laterModel,name:'模型 B'}],remainingMicroCny:5_000_000} : originalGet(path);
  const controller=new f.QaSessionController(f.transport,qaView(),f.client);
  controller.platformAccounts=true;await controller.loadPlatformModels();
  f.transport.postForInstance=async()=>{throw Error('offline');};
  controller.question='合成模型问题';await controller.send();
  const pending=JSON.parse(f.local.raw)[0];assert.equal(pending.modelId,modelId);
  controller.platformModelId=laterModel;
  await f.client.stopPending(pending.sessionId);
  const cancelled=JSON.parse(f.local.raw)[0];assert.equal(cancelled.modelId,modelId);assert.equal(cancelled.cancelRequested,true);
  controller.dispose();f.transport.postForInstance=post;
  const next=new f.QaTaskClient(f.transport,f.local,f.instanceId);t.after(()=>next.stop());
  await next.connect();
  const submissions=f.requests.filter(request=>request.method==='POST'&&request.path==='/rag/tasks');
  assert.equal(submissions.length,1);assert.equal(submissions[0].body.modelId,modelId);
  assert.equal(submissions[0].body.submissionId,pending.submissionId);
  assert.equal([...f.tasks.values()][0].state,'cancelled');
});

test('a refresh keeps the chosen model through errors and requires consent to use a replacement', async () => {
  const { QaSessionController } = await loadQaTasks();
  const a = { id: randomUUID(), name: '模型 A' }, b = { id: randomUUID(), name: '模型 B' };
  let access = { models: [a,b], remainingMicroCny: 50000 };
  const controller = new QaSessionController({ get: async () => access }, qaView());
  controller.platformAccounts = true;
  controller.question = '准备继续编辑的问题';
  await controller.loadPlatformModels();
  controller.platformModelId = b.id;
  access = { models: [a,b], remainingMicroCny: '0' };
  await controller.loadPlatformModels();
  assert.equal(controller.canSendModel(), false);
  assert.equal(controller.platformRemaining, -1);
  access = { models: [a,b], remainingMicroCny: 50000 };
  await controller.loadPlatformModels();
  assert.equal(controller.platformModelId, b.id);
  access = { models: [a], remainingMicroCny: 50000 };
  await controller.loadPlatformModels();
  await controller.loadPlatformModels();
  assert.equal(controller.platformModelId, '');
  assert.match(controller.platformIssue(), /重新选择/);
  await controller.sendTask();
  assert.equal(controller.question, '准备继续编辑的问题');
  controller.platformModelId = a.id;
  assert.equal(controller.canSendModel(), true);
  controller.dispose();
});

test('missing service blocks every generation entry without losing drafts or history', async () => {
  const { QaSessionController } = await loadQaTasks();
  let configured = false, requests = 0;
  const controller = new QaSessionController({ postStream: async () => { requests++; } },
    { ...qaView(), isConfigured: () => configured });
  const existing = [{ id: 'q', role: 'user', content: '已保存的问题' }, { id: 'a', role: 'assistant', content: '旧回答' }];
  controller.messages = existing;
  controller.question = '已输入的问题';
  assert.equal(controller.canSendModel(), false);
  await controller.send();
  await controller.runAttempt({ request: { question: '重试' }, userId: 'q', answerId: 'a', saveOnly: false });
  assert.equal(requests, 0);
  assert.equal(controller.question, '已输入的问题');
  assert.deepEqual(controller.messages, existing);
  assert.equal(controller.messages[1].content, '旧回答');
  configured = true;
  assert.equal(controller.canSendModel(), true);
  await controller.send();
  assert.equal(requests, 1);
  controller.dispose();
});

test('an unavailable service does not start a task or replace the current question on retry', async () => {
  const { QaSessionController } = await loadQaTasks();
  let writes = 0;
  const client = { ready: true, questionEditing: true, submit: async () => { writes++; }, stop() {} };
  const controller = new QaSessionController({}, { ...qaView(), isConfigured: () => false }, client);
  controller.question = '等待服务恢复';
  controller.taskCanRetry = true;
  controller.selectedTask = { id: 'prior', question: '之前的提问' };
  controller.blockTaskSubmission = () => false;
  await controller.retryTask();
  await controller.send();
  assert.equal(writes, 0);
  assert.equal(controller.question, '等待服务恢复');
  assert.equal(controller.canEditQuestion('q'), false);
  controller.dispose();
});
