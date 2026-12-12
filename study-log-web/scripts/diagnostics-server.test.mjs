import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFile, mkdir, mkdtemp, rm, rmdir } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(new URL('../package.json',import.meta.url)), ts=require('typescript');
async function load(file, extras={}) {
 const source=await readFile(new URL(file,import.meta.url),'utf8'),module={exports:{}};
 runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,
 {module,exports:module.exports,process,setTimeout,clearTimeout,Date,Symbol,Buffer,console,...extras,
 require:name=>extras.dependencies?.[name] ?? createRequire(new URL(file,import.meta.url))(name)});
 return module.exports;
}
test('real server request channel correlates completion, discards URL and headers, and supports bounded export/clear', async()=>{
 const root=await mkdtemp(path.join(os.tmpdir(),'study-server-diagnostics-'));
 const diag=await load('../lib/server-diagnostics.ts',{process:{env:{DIAGNOSTICS_ROOT:root}}});
 diag.installServerDiagnostics();
 const server=createServer((request,response)=>{response.writeHead(request.url.includes('reject')?401:200);response.end('PRIVATE_BODY')});
 server.listen(0,'127.0.0.1');await once(server,'listening');
 try {
  const id=randomUUID(),flow=randomUUID();
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/study-log/api/search?q=PRIVATE_QUERY&reject=1',
    {headers:{'X-Study-Log-Request':id,'X-Study-Log-Trace':flow,Authorization:'Bearer PRIVATE_TOKEN'}});
  await response.text();assert.equal(response.status,401);assert.equal(response.headers.get('X-Study-Log-Request'),id);
  const text=await diag.serverDiagnosticExport(), bundle=JSON.parse(text);
  assert.doesNotMatch(text,/PRIVATE/);
  assert.ok(bundle.records.some(row=>row.event==='request.start'&&row.requestId===id&&row.flowId===flow));
  assert.ok(bundle.records.some(row=>row.event==='request.end'&&row.status===401&&row.operation==='search'&&row.requestId===id));
  const blocked=path.join(root,'technical-v1.json.tmp');
  await mkdir(blocked);
  await assert.rejects(diag.clearServerDiagnostics(),/unavailable/);
  await rmdir(blocked);
  assert.ok(JSON.parse(await diag.serverDiagnosticExport()).records.some(row=>row.requestId===id));
  await diag.clearServerDiagnostics();assert.equal(JSON.parse(await diag.serverDiagnosticExport()).records.length,0);
 }finally{server.close();await once(server,'close');await new Promise(r=>setTimeout(r,150));await rm(root,{recursive:true,force:true})}
});
test('signed seven-day app token expiry is distinguished from a bad token without logging token contents',async()=>{
 const events=[];let now=Date.now();
 const auth=await load('../lib/auth.ts',{Date:class extends Date{static now(){return now}},
 dependencies:{'@/lib/config':{getSessionSecret:()=> 'synthetic-session-secret-at-least-32-characters',getAppPassword:()=> 'synthetic-password',getCookieSecure:()=>false},
 './server-diagnostics':{recordServerDiagnostic:row=>events.push(row)}}});
 const {NextRequest}=require('next/server');
 const token=auth.createAppToken().token;
 const req=()=>new NextRequest('https://synthetic.invalid/study-log/api/logs',{headers:{Authorization:'Bearer '+token}});
 assert.equal(auth.isAuthenticated(req()),true);
 now+=7*86400000+1000;assert.equal(auth.isAuthenticated(req()),false);assert.equal(events.at(-1).code,1);
 auth.isAuthenticated(new NextRequest('https://synthetic.invalid/study-log/api/logs',{headers:{Authorization:'Bearer PRIVATE_TOKEN'}}));
 assert.equal(events.at(-1).code,2);assert.ok(!JSON.stringify(events).includes(token));assert.doesNotMatch(JSON.stringify(events),/PRIVATE/);
});
