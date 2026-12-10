import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from 'node:http';
import { once } from 'node:events';
import * as core from '../public/ui/diagnostics.mjs';

test('diagnostics allowlist excludes content, credential, identifiers and arbitrary strings at ingestion', () => {
  const row = core.cleanEvent({event:'request.end',platform:'browser',version:'0.3.0',operation:'search',status:200,
    requestId:'10000000-0000-4000-8000-000000000001',flowId:'20000000-0000-4000-8000-000000000001',
    question:'PRIVATE_QUESTION',query:'PRIVATE_QUERY',token:'PRIVATE_TOKEN',url:'/api/logs/PRIVATE_DATE',
    account:'PRIVATE_ACCOUNT',workspace:'PRIVATE_WORKSPACE',error:'PRIVATE_ERROR',durationMs:10});
  assert.equal(row.version,'0.3.0');
  assert.equal(row.operation,'search');
  assert.doesNotMatch(JSON.stringify(row),/PRIVATE/);
  assert.equal(core.cleanEvent({event:'PRIVATE_EVENT'}),null);
  assert.doesNotMatch(JSON.stringify(core.cleanEvent({event:'request.end',operation:'PRIVATE_OPERATION',status:'PRIVATE_STATUS',code:'PRIVATE_CODE',version:'PRIVATE_VERSION',requestId:'PRIVATE_ID'})),/PRIVATE/);
  for (const value of ['/study-log/api/search?q=PRIVATE_QUERY','/api/logs/PRIVATE_DATE?secret=PRIVATE_KEY','/api/PRIVATE_ID','https://PRIVATE_HOST/api/search?q=PRIVATE']) {
    assert.ok(['search','logs','unknown'].includes(core.operation(value)));
  }
});

test('retention applies age and UTF8 capacity together and strips historical extra fields', () => {
  const now=Date.now(), rows = [
    {event:'app.start',time:now-8*core.DAY,secret:'PRIVATE_OLD'},
    {event:'app.background',time:now-10000,secret:'PRIVATE_RECENT'},
    {event:'app.foreground',time:now}
  ];
  assert.equal(core.prune(rows,7,50000,now).length,2);
  const budget=JSON.stringify(core.prune(rows,7,50000,now).slice(-1)).length+1;
  const result=core.prune(rows,7,budget,now); assert.equal(result.length,1);
  assert.ok(new TextEncoder().encode(JSON.stringify(result)).length<=budget);
  assert.doesNotMatch(JSON.stringify(result),/PRIVATE/);
  assert.equal(core.prune([{event:'app.start',time:now+120000}],7,50000,now).length,0);
});

test('export ranges are exactly 1h, 24h, 3d and all; unsupported values use 24h', () => {
  const now=Date.now(), rows=[0,2,30,80].map(hours=>core.cleanEvent({event:'app.start'},now-hours*3600000));
  for (const [hours,count] of [[1,1],[24,2],[72,3],[0,4],[-1,2],[999,2]])
    assert.equal(core.exportBundle(rows,'browser',hours,now).records.length,count);
});

test('Windows file store survives restart, sanitizes old files, respects clear and bounds', async () => {
  const { createDiagnosticStore }=await import('../../ops/electron/diagnostics.mjs');
  const root=await mkdtemp(path.join(os.tmpdir(),'study-diagnostics-'));
  try {
    const file=path.join(root,'technical-v1.json'),now=Date.now();
    await writeFile(file,JSON.stringify([{event:'app.start',time:now-8*core.DAY},{event:'app.foreground',time:now,secret:'PRIVATE_PERSISTED'}]));
    let store=createDiagnosticStore(root,core,'0.3.0');
    await store.record({event:'request.end',operation:'search',query:'PRIVATE_QUERY',status:401,authorization:'PRIVATE_AUTH'});
    let text=await store.read(0); assert.doesNotMatch(text,/PRIVATE/);assert.equal(JSON.parse(text).records.length,2);
    store=createDiagnosticStore(root,core,'0.3.0');assert.equal(JSON.parse(await store.read()).records.length,2);
    await store.clear();assert.equal(JSON.parse(await store.read()).records.length,0);
    assert.ok((await readFile(file)).byteLength<10*1024*1024);
    await writeFile(file,'corrupt PRIVATE');store=createDiagnosticStore(root,core,'0.3.0');
    await store.record({event:'app.start'});assert.equal(JSON.parse(await store.read()).records.length,1);
    await store.flush();
  } finally { await rm(root,{recursive:true,force:true}); }
});
