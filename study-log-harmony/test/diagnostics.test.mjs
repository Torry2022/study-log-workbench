import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
const ts = createRequire(new URL('../../study-log-web/package.json',import.meta.url))('typescript');
const source = await readFile(new URL('../entry/src/main/ets/common/diagnostics/Diagnostics.ets',import.meta.url),'utf8');
function harness(saved, now=Date.now()) {
  const files = new Map(saved === undefined ? [] : [['/private/technical-diagnostics-v1.json',saved]]);
  const opened = new Map(); let clock=now;
  const fileIo = {
    accessSync:p=>files.has(p),statSync:p=>({size:Buffer.byteLength(files.get(p)||'')}),
    readTextSync:p=>files.get(p),
    openSync(p){opened.set(1,p);return{fd:1}}, writeSync(_fd,text){files.set(opened.get(1),text)},closeSync(){},fsyncSync(){},
    renameSync(a,b){files.set(b,files.get(a));files.delete(a)},OpenMode:{CREATE:1,WRITE_ONLY:2,TRUNC:4}
  };
  const module={exports:{}};
  runInNewContext(ts.transpileModule(source.replace(/^import .*;\r?\n/gm,''),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,
    {module,exports:module.exports,fileIo,util:{generateRandomUUID:randomUUID},bundleManager:{BundleFlag:{GET_BUNDLE_INFO_DEFAULT:0},getBundleInfoForSelfSync:()=>({versionName:'0.3.0'})},
      Date:class extends Date{static now(){return clock}},setTimeout,clearTimeout,JSON,Number,Array,Error});
  const store=new module.exports.DiagnosticStore();store.initialize('/private');
  return{store,files,fileIo,advance:ms=>clock+=ms,load:()=>JSON.parse(store.export(0))};
}
test('native storage sanitizes historical fields, paths, text and future records before persistence',()=>{
  const now=Date.now(), id=randomUUID(), old=[
    {time:now,event:'request.end',operation:'search',flowId:id,requestId:randomUUID(),status:401,query:'PRIVATE_QUERY',password:'PRIVATE_PASSWORD',path:'PRIVATE_PATH'},
    {time:now,event:'PRIVATE_EVENT',operation:'logs'},
    {time:now+120000,event:'app.start'},
    {time:now-8*86400000,event:'auth.accepted'}
  ];
  const {store,files,load}=harness(JSON.stringify({flowId:id,records:old}),now);
  assert.equal(load().records.length,2);
  assert.equal(load().records[0].flowId,id);
  assert.doesNotMatch(files.get('/private/technical-diagnostics-v1.json'),/PRIVATE/);
  assert.doesNotMatch(store.export(),/PRIVATE/);
  assert.equal(load().records[1].version,'0.3.0');
  store.clear();assert.equal(load().records.length,0);
});
test('native search flow persists across process restart and remains linked through auth restore',()=>{
  const first=harness();first.store.newFlow();
  for(const event of ['search.start','search.results','navigation.start','navigation.found','app.background'])first.store.record(event,'search');
  first.store.flush();const flow=first.store.currentFlow();
  const second=harness(first.files.get('/private/technical-diagnostics-v1.json'));
  assert.equal(second.store.currentFlow(),flow);
  for(const event of ['app.foreground','auth.restore','credential.found','auth.rejected','auth.accepted'])second.store.record(event,'auth');
  const records=second.load().records;assert.ok(records.filter(row=>row.event!=='app.start').every(row=>row.flowId===flow));
  second.advance(8*86400000);assert.equal(second.load().records.length,0);
  first.store.flush();second.store.flush();
});
test('native ranges, corrupt storage, oversized storage and clear retain usable diagnostics',()=>{
  const {store,files,advance,load}=harness('{PRIVATE_CORRUPT');
  assert.ok(load().records.some(row=>row.event==='storage.reset'));
  store.clear();store.record('auth.accepted','auth');advance(2*3600000);store.record('app.foreground');
  assert.equal(JSON.parse(store.export(1)).records.length,1);
  assert.equal(JSON.parse(store.export(24)).records.length,2);
  store.clear();assert.equal(load().records.length,0);
  assert.ok(Buffer.byteLength(files.get('/private/technical-diagnostics-v1.json'))<=10*1024*1024);
  const oversized=harness('x'.repeat(10*1024*1024+1));assert.ok(oversized.load().records.length<=2);oversized.store.flush();
  store.flush();
});

test('failed native clear preserves the recorded events and the active flow',()=>{
  const {store,load,fileIo}=harness();
  store.record('navigation.found','logs');
  const saved=load(),flow=store.currentFlow(),rename=fileIo.renameSync;
  fileIo.renameSync=()=>{throw new Error('write failed')};
  store.clear();assert.equal(store.limited,true);
  fileIo.renameSync=rename;
  assert.equal(store.currentFlow(),flow);
  assert.deepEqual(load().records,saved.records);
  store.clear();assert.equal(store.limited,false);
  assert.notEqual(store.currentFlow(),flow);
  assert.deepEqual(load().records,[]);
});

test('diagnostic actions require a current session until the picker returns', async () => {
  const read = file => readFile(new URL('../entry/src/main/ets/common/' + file + '.ets', import.meta.url), 'utf8');
  const [panel, document, api] = await Promise.all(['ui/DiagnosticsPanel', 'files/DocumentExport', 'network/ApiClient'].map(read));
  const methods = panel.slice(panel.indexOf('  private revision:'), panel.indexOf('  build()'));
  const confirm = api.slice(api.indexOf('  async confirmSession('), api.indexOf('  setUnauthorizedHandler('));
  const code = ts.transpileModule(document.slice(document.indexOf('export async function saveExport')) +
    '\nexport class Client {\n' + confirm + '\n}\nexport class Panel {\n' + methods + '\n}', {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  });
  const module = { exports: {} }, writes = [];
  let select, started, expired = 0;
  const context = { module, exports: module.exports,
    diagnostics: { export: () => '{"records":[{}]}', clear: () => writes.push('clear') },
    util: { TextEncoder: class { encodeInto() { return new Uint8Array(1); } } },
    picker: { DocumentSaveOptions: class {}, DocumentViewPicker: class {
      save() { return new Promise(resolve => { select = resolve; started(); }); }
    } },
    fileIo: { OpenMode: {}, openSync: uri => ({ fd: uri }), writeSync: fd => writes.push(fd), closeSync() {} },
    appFeedback: { show: () => writes.push('success') }
  };
  runInNewContext(code.outputText, context);
  const client = context.apiClient = new module.exports.Client();
  client.getConnectionBinding = () => client.token;
  client.onUnauthorized = () => expired++;
  const page = new module.exports.Panel();
  page.getUIContext = () => ({ getHostContext: () => ({}) });
  await page.runAction('clear');
  client.token = 'synthetic';
  client.request = async () => ({ authenticated: false });
  await page.runAction('export');
  assert.equal(expired, 1);
  client.request = async () => ({ authenticated: 'false' });
  await page.runAction('clear');
  client.request = async () => { throw Error('offline'); };
  await page.runAction('clear');
  assert.equal(expired, 1);
  assert.deepEqual(writes, []);
  client.request = async () => ({ authenticated: true });
  await page.runAction('read');
  assert.equal(page.recordCount, 1);
  for (const reason of ['close', 'switch', 'current']) {
    const pickerPanel = new module.exports.Panel();
    pickerPanel.getUIContext = page.getUIContext;
    const opened = new Promise(resolve => { started = resolve; });
    const pending = pickerPanel.runAction('export');
    await opened;
    if (reason === 'close') pickerPanel.aboutToDisappear();
    if (reason === 'switch') client.token = 'another';
    select([reason]);
    await pending;
  }
  await page.runAction('clear');
  assert.deepEqual(writes, ['current', 'success', 'clear', 'success']);
});
