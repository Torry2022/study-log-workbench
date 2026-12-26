import { qaConfigured } from '../entry/src/main/ets/common/network/InstanceConfig.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { fixture, task, session, qaView } from './qa-task-fixture.mjs';

async function setup(t) {
  const f = await fixture(), a = session(), b = session();
  f.sessions.set(a.id, a); f.sessions.set(b.id, b);
  const running = task(a.id); f.tasks.set(running.id, running);
  await f.client.connect();
  const busy = [];
  const controller = new f.QaSessionController(f.transport, qaView(), f.client);
  controller.view.onBusyChange = value => busy.push(value);
  controller.activate();
  t.after(() => controller.dispose());
  return { ...f, a, b, running, controller, busy };
}
test('input waits for both the transition and the saved conversation, including an overlapping new question', async t => {
  const f = await setup(t), c = f.controller, get = f.transport.get;
  await c.openSession(f.b.id);
  const transitions = [];
  c.view.onBeforeSessionChange = () => new Promise(resolve => transitions.push(resolve));
  let finishRead;
  f.transport.get = async path => {
    if (path.includes(f.a.id)) await new Promise(resolve => { finishRead = resolve; });
    return get(path);
  };
  const opening = c.openSession(f.a.id);
  assert.equal(c.sessionLoading, true);
  assert.equal(c.switchingSession, true);
  transitions.shift()();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.switchingSession, true);
  const fresh = c.newSession();
  assert.equal(c.switchingSession, true);
  finishRead();
  await opening;
  assert.equal(c.switchingSession, true, 'a late read cannot unlock a newer transition');
  transitions.shift()();
  await fresh;
  assert.equal(c.sessionId, '');
  assert.equal(c.switchingSession, false);
  assert.equal(c.sessionLoading, false);
  c.question = '新问题';
  await c.loadSessions();
  assert.equal(c.question, '新问题');
});

test('legacy history protects the original input until the read and transition both finish', async t => {
  const f = await fixture(), target = session(), c = new f.QaSessionController(f.transport, qaView());
  f.sessions.set(target.id, target);
  c.activate();
  t.after(() => c.dispose());
  c.question = '切换前输入';
  let release;
  c.view.onBeforeSessionChange = () => new Promise(resolve => { release = resolve; });
  const opening = c.openSession(target.id, true);
  assert.equal(c.switchingSession, true);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(c.switchingSession, true);
  await c.send();
  assert.equal(c.question, '切换前输入');
  assert.equal(f.requests.some(request => request.method === 'POST'), false);
  release();
  await opening;
  assert.equal(c.switchingSession, false);
  assert.equal(c.sessionId, target.id);
  assert.equal(c.question, '');
});

test('a late answer selection cannot send or clear a changed question', async t => {
  const f = await setup(t), c = f.controller;
  await c.openSession(f.b.id);
  let resume;
  c.commitAnswerSelection = () => new Promise(resolve => { resume = resolve; });
  c.question = '原问题';
  const sending = c.send();
  c.question = '新的追问';
  resume(true);
  await sending;
  assert.equal(c.question, '新的追问');
  assert.equal(c.sending, false);
  assert.equal(f.requests.some(request => request.method === 'POST'), false);
});

test('failed navigation unlocks input and a same-session refresh never takes it away', async t => {
  const f = await setup(t), c = f.controller, get = f.transport.get;
  await c.openSession(f.b.id);
  const refresh = c.readTaskSession(f.b.id, c.sessionRequestRevision);
  assert.equal(c.sessionLoading, true);
  assert.equal(c.switchingSession, false);
  c.question = '刷新期间输入';
  await refresh;
  assert.equal(c.question, '刷新期间输入');
  f.transport.get = async path => { if (path.includes(f.a.id)) throw Error('synthetic read failure'); return get(path); };
  await c.openSession(f.a.id);
  assert.equal(c.failedSessionId, f.a.id);
  assert.equal(c.switchingSession, false);
  assert.equal(c.sessionLoading, false);
});

test('a remote deletion keeps the unsent follow-up without recreating the deleted conversation', async t => {
  const f = await setup(t), c = f.controller;
  const nav = new f.QaNavigationController(f.transport, { active: () => true });
  c.view.onSessionsChange = list => nav.acceptQaNavigation(list);
  c.view.onTasksChange = list => nav.acceptQaTaskNavigation(list);
  await nav.loadQaNavigation();
  assert.ok(nav.qaSessions.some(item => item.id === f.b.id));
  await c.openSession(f.b.id);
  const draft = '  没有发送的追问\n第二行  ';
  c.question = draft;
  f.sessions.delete(f.b.id);
  await c.readTaskSession(f.b.id, c.sessionRequestRevision);
  assert.equal(c.sessionId, '');
  assert.equal(c.question, draft);
  assert.equal(c.sessionLoading, false);
  assert.match(c.noticeMessage, /未发送/);
  assert.ok(!c.sessions.some(item => item.id === f.b.id));
  assert.ok(!nav.qaSessions.some(item => item.id === f.b.id), 'the sidebar must drop the deleted session');
  assert.ok(nav.qaSessions.some(item => item.id === f.a.id));
  assert.equal(f.requests.filter(request => request.method !== 'GET').length, 0);
});

test('retrying an old answer cannot replace a new unsent follow-up', async t => {
  const f = await setup(t), c = f.controller;
  f.running.state = 'failed'; f.running.revision++;
  await f.client.refresh(); await c.openSession(f.a.id);
  assert.equal(c.taskCanRetry, true);
  c.question = '保留未发出的追问';
  await c.retryAnswer(f.running.id);
  await c.retryTask();
  assert.equal(c.question, '保留未发出的追问');
  assert.equal(f.requests.some(request => request.method === 'POST'), false);
});

test('approved switch from generating A to idle B discards input only after a successful read', async t => {
  const f = await setup(t), c = f.controller;
  await c.openSession(f.a.id); assert.equal(c.sending, true); assert.equal(f.busy.at(-1), false);
  c.question = 'A的未发送草稿'; await c.openSession(f.b.id, true);
  assert.equal(c.sending, false); assert.equal(c.question, '', 'discarded A input must not appear in B');
  c.question = 'B的未发送草稿'; await c.openSession(f.a.id, true);
  assert.equal(c.question, ''); assert.equal(c.sending, true);
  await c.openSession(f.b.id, true); assert.equal(c.question, '');
  assert.equal(f.requests.filter(request => request.method !== 'GET').length, 0);
});
test('background completion belongs to A and cannot consume the visible B input', async t => {
  const f = await setup(t), c = f.controller;
  await c.openSession(f.a.id); c.question = 'A草稿'; await c.openSession(f.b.id, true); c.question = 'B草稿';
  f.running.state = 'cancelled'; f.running.revision++; await f.client.refresh();
  assert.equal(c.sessionId, f.b.id); assert.equal(c.question, 'B草稿'); assert.equal(c.sending, false);
  await c.openSession(f.a.id, true); assert.equal(c.question, ''); assert.equal(c.sending, false);
});
test('approved new-conversation navigation does not keep a discarded input', async t => {
  const f = await setup(t), c = f.controller;
  c.question = '尚未创建会话的草稿'; await c.openSession(f.b.id, true);
  assert.equal(c.question, '');
  await c.newSession(); assert.equal(c.sessionId, ''); assert.equal(c.question, '');
});

async function method(file, name, next, globals = {}) {
  const source = (await readFile(new URL(`../entry/src/main/ets/${file}.ets`, import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
  const start = source.indexOf(`  private ${name}(`), end = source.indexOf(`  private ${next}(`, start);
  assert.ok(start >= 0 && end > start, `${name} source boundaries`);
  const module = { exports: {} };
  const code = ts.transpileModule(`class Host { ${source.slice(start, end)} } exports.invoke = Host.prototype.${name};`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  runInNewContext(code, { module, exports: module.exports, setTimeout, $r: value => value, ...globals });
  return module.exports.invoke;
}

test('normal shell and page entry preserve cancelled or failed navigation input and consume confirmed success', async t => {
  const f = await setup(t), c = f.controller;
  await c.openSession(f.a.id);
  const modules = { qaBusy: false, qaDirty: true, qaPending: false, qaRequestRevision: 0 };
  c.view.onQuestionChange = value => modules.qaDirty = !!value.trim();
  let dialog, pending;
  const watch = await method('features/qa/QaPage', 'navigationRequestChanged', 'retrySession');
  const navigation = { closeNavigation() {} }, host = { modules, workspaceNavigationView: navigation,
    workspaceAiCapabilities: { features: { rag: { supported: true, configured: true } } } };
  const switchSession = await method('pages/Index', 'switchQaSession', 'confirmQaDelete', {
    qaConfigured,
    AlertDialog: { show: value => { dialog = value; } }, appFeedback: { show() { throw Error('unexpected busy guard'); } }
  });
  const page = { data: { openSession: (id, discard) => { pending = c.openSession(id, discard); }, newSession: () => { pending = c.newSession(); } } };
  const dispatch = async () => {
    page.navigationRequestRevision = modules.qaRequestRevision; page.navigationSessionId = modules.qaSessionId;
    watch.call(page); await pending;
  };
  c.question = '  原始草稿  '; switchSession.call(host, f.b.id);
  assert.ok(dialog); dialog.primaryButton.action();
  assert.equal(modules.qaRequestRevision, 0); assert.equal(c.question, '  原始草稿  ');
  const get = f.transport.get;
  f.transport.get = async path => { if (path.includes(f.b.id)) throw Error('isolated read failure'); return get(path); };
  dialog.secondaryButton.action(); await dispatch();
  assert.equal(c.question, '  原始草稿  '); assert.equal(modules.qaDirty, true);
  assert.match(c.errorMessage, /isolated read failure/);
  assert.equal(c.taskBlocked, true);
  const writes = f.requests.filter(request => request.method !== 'GET').length;
  await c.send(); assert.equal(f.requests.filter(request => request.method !== 'GET').length, writes, 'failed target cannot receive the retained source input');
  const retry = await method('features/qa/QaPage', 'retrySession', 'discardRequested', { AlertDialog: { show: value => { dialog = value; } } });
  c.question = '失败后修改的新稿'; retry.call({ data: c }); dialog.primaryButton.action();
  assert.equal(c.question, '失败后修改的新稿');
  f.transport.get = get; retry.call({ data: c }); await dialog.secondaryButton.action();
  assert.equal(c.sessionId, f.b.id); assert.equal(c.question, ''); assert.equal(modules.qaDirty, false);
  assert.equal(c.sending, false); assert.equal(f.running.state, 'running');
  switchSession.call(host, f.a.id); await dispatch(); assert.equal(c.sending, true);
  c.question = '新建前草稿'; modules.qaDirty = true;
  switchSession.call(host, ''); dialog.primaryButton.action(); assert.equal(c.question, '新建前草稿');
  dialog.secondaryButton.action(); await dispatch(); assert.equal(c.sessionId, ''); assert.equal(c.question, '');
  c.question = '保留的新稿'; modules.qaDirty = true; switchSession.call(host, f.b.id);
  host.workspaceNavigationView = undefined; dialog.secondaryButton.action(); assert.equal(c.question, '保留的新稿');
});

test('late reads cannot discard a newer session input', async t => {
  const f = await setup(t), c = f.controller, get = f.transport.get;
  let release; f.transport.get = async path => { if (path.includes(f.b.id)) await new Promise(resolve => { release = resolve; }); return get(path); };
  await c.openSession(f.a.id); c.question = 'A草稿'; const old = c.openSession(f.b.id);
  await new Promise(resolve => setImmediate(resolve));
  await c.openSession(f.a.id); c.question = 'A当前草稿'; release(); await old;
  assert.equal(c.sessionId, f.a.id); assert.equal(c.question, 'A当前草稿');
});

test('idle B can be renamed and deleted while A keeps generating', async t => {
  const f = await setup(t), c = f.controller;
  await c.openSession(f.a.id); await c.openSession(f.b.id);
  f.transport.patch = async (path, body) => { assert.equal(path, `/rag/sessions/${f.b.id}`); assert.equal(body.baseVersion, f.b.version); f.b.title = body.title; return { session: f.b }; };
  f.transport.delete = async path => { assert.equal(path, `/rag/sessions/${f.b.id}`); f.sessions.delete(f.b.id); return { ok: true }; };
  let busy = f.busy.at(-1);
  const nav = new f.QaNavigationController(f.transport, { active: () => true, busy: () => busy,
    setBusy: value => { busy = value; }, activeSession: () => c.sessionId, clearSession: () => c.newSession(),
    onDeletedSession: id => c.forgetTaskSession(id) });
  nav.qaSessions = [f.a, f.b]; nav.qaRenameId = f.b.id; nav.qaRenameTitle = 'B改名';
  await nav.commitQaRename(); assert.equal(nav.qaNavigationError, ''); assert.equal(f.b.title, 'B改名');
  await nav.deleteQaSession(f.b.id); assert.equal(nav.qaNavigationError, '');
  await c.openSession(f.a.id); assert.equal(c.sending, true); assert.equal(f.running.state, 'running');
});
