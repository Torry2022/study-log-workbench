import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { once } from 'node:events';
const [appRoot, output] = process.argv.slice(2);
assert.ok(path.isAbsolute(appRoot) && path.isAbsolute(output));
const { chromium, webkit, expect } = createRequire(path.join(appRoot, 'package.json'))('@playwright/test');
await fs.mkdir(output, { recursive: true });
const data = await fs.mkdtemp(path.join(output, 'synthetic-instance-')); await fs.mkdir(path.join(data, '.backups'), { recursive: true });
await fs.writeFile(path.join(data, '.instance.json'), JSON.stringify({ schemaVersion: 1, id: randomUUID() }));
const fileName = '2026-10_学习日志.md';
const evidence = ['第一次核对学习进展。', '再次核对学习进展。', '另一轮的独立进展。'];
await fs.writeFile(path.join(data, fileName), '## 2026-10-01\n\n### 进展记录\n\n' + evidence.join('\n\n') + '\n');
const reserve = http.createServer(); reserve.listen(0, '127.0.0.1'); await once(reserve, 'listening');
const port = reserve.address().port; await new Promise(resolve => reserve.close(resolve));
const base = `http://127.0.0.1:${port}/study-log`;
const safe = Object.fromEntries(['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA','PATH','Path','COMSPEC','PLAYWRIGHT_BROWSERS_PATH'].filter(k => process.env[k]).map(k => [k,process.env[k]]));
const app = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)], { cwd: appRoot, windowsHide: true, env: { ...safe,
  LOG_ROOT:data, BACKUP_ROOT:path.join(data,'.backups'), APP_PASSWORD:'synthetic-history-password', SESSION_SECRET:'synthetic-history-session-secret-local-only', COOKIE_SECURE:'false',
  RAG_RUNTIME:'legacy', CHAT_API_KEY:'', DEEPSEEK_API_KEY:'', DASHSCOPE_API_KEY:'', STUDY_LOG_MCP_URL:'http://127.0.0.1:1/mcp' } });
let log='', browser, fixtureSession; app.stdout.on('data',x=>log+=x); app.stderr.on('data',x=>log+=x);
const sleep=ms=>new Promise(r=>setTimeout(r,ms)); const results=[];
const make = rounds => {
  const messages = Array.from({length:rounds},(_,i)=>[{id:`q${i}`,role:'user',content:`第 ${i+1} 轮：回顾这段时间的学习进展`,status:'complete'},
  {id:`a${i}`,role:'assistant',content:`### 第 ${i+1} 轮合成回答\n\n`+Array.from({length:8},(_,j)=>`第${j+1}段：已记录问题、尝试和下一步进展。`).join('\n\n'),status:'complete',citations:[]}]).flat();
  for (const round of [20, 21]) {
    const answer = messages[round * 2 + 1];
    const excerpt = round === 20 ? evidence.slice(0, 2).join(' ') : evidence[2];
    answer.citations = Array.from({length:4}, (_, i) => ({
      sourceId:'S' + (i+1), date:'2026-10-01', month:'2026-10', fileName, heading:'进展记录',
      headingIndex:0, chunkId:'2026-10-01:0:' + i, contentHash:'a'.repeat(64),
      excerpt: i === 1 ? '仅在旧日志中出现的内容。' : excerpt
    }));
    if (round === 20) answer.content = '原文“' + evidence[0] + '”[S1]\n\n' + answer.content + '\n\n原话“' + evidence[1] + '”[S1]。[S2]';
    else answer.content += '\n\n另一轮的依据。[S1]';
  }
  return messages;
};
try {
  for(let i=0;i<180;i++){try{if((await fetch(base)).status<500)break;}catch{} await sleep(200);}
  for(const [engine,launcher] of [['chromium',chromium],['webkit',webkit]]) {
    browser=await launcher.launch(); const context=await browser.newContext({viewport:{width:1440,height:900}});
    const login=await context.request.post(`${base}/api/auth/login`,{data:{password:'synthetic-history-password'}}); assert.equal(login.status(),200);
    if(!fixtureSession){const saved=await context.request.post(`${base}/api/rag/sessions`,{data:{id:randomUUID(),mutationId:randomUUID(),baseVersion:null,answerMode:'logs_only',messages:make(55)}});
    assert.equal(saved.status(),200,await saved.text()); fixtureSession=(await saved.json()).session;} const session=fixtureSession;
    const page=await context.newPage(), errors=[], reads=[]; page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(r.url().includes(`/api/rag/sessions/${session.id}`)) reads.push(r.url());});
    await page.route('**/api/capabilities', route => route.fulfill({json:{
      instanceId:'47a00c64-9cd3-48be-8b18-9ce3c7cc4b3d', features:{rag:{supported:true,configured:true}}
    }}));
    await page.goto(`${base}?view=qa&session=${session.id}`);
    await expect(page.locator('[data-rag-message-id]')).toHaveCount(20,{timeout:30000}); await page.evaluate(()=>document.fonts.ready); await sleep(300);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight-scrollY-innerHeight<6),'opens at bottom');
    await expect(page.locator('.qa-history-tick')).toHaveCount(30);
    await expect.poll(()=>page.locator('.qa-history-rail').evaluate(node=>node.getBoundingClientRect().left-document.querySelector('.rag-workspace').getBoundingClientRect().left)).toBe(16);
    assert.ok(reads.every(url=>url.includes('history=recent')),'no hidden full history download');
    const renameKeepingWindow = async suffix => {
      const before = await page.locator('[data-rag-message-id]').evaluateAll(nodes => nodes.map(node => node.dataset.ragMessageId));
      const anchor = await page.locator('[data-rag-message-id]').evaluateAll(nodes => { const node=nodes.find(n=>n.getBoundingClientRect().bottom>100); return {id:node.dataset.ragMessageId,top:node.getBoundingClientRect().top}; });
      await page.locator(`[data-session-id="${session.id}"]`).getByRole('button',{name:/^管理会话：/}).click();
      await page.getByRole('button',{name:'重命名',exact:true}).click();
      const title=page.getByRole('textbox',{name:'会话标题',exact:true}); await title.fill(`合成历史重命名 ${engine} ${suffix}`);
      const changed=page.waitForResponse(r=>r.request().method()==='PATCH'&&new URL(r.url()).pathname.endsWith('/api/rag/sessions/'+session.id));
      await title.press('Enter'); assert.equal((await changed).status(),200); await expect(title).toHaveCount(0);
      await expect(page.locator('[data-rag-message-id]')).toHaveCount(before.length);
      assert.deepEqual(await page.locator('[data-rag-message-id]').evaluateAll(nodes=>nodes.map(node=>node.dataset.ragMessageId)),before,'rename preserves the loaded message window');
      await expect.poll(()=>page.locator(`[data-rag-message-id="${anchor.id}"]`).evaluate(node=>node.getBoundingClientRect().top)).toBeCloseTo(anchor.top,0);
      await expect(page.locator('.back-to-top-control')).toBeHidden();
      await page.screenshot({path:path.join(output,`${engine}-rename-${suffix}.png`)});
    };
    await renameKeepingWindow('recent');
    const last=page.locator('.qa-history-tick').last(); await last.hover(); await expect(page.locator('.qa-history-peek')).toContainText('55');
    const tickBox=await last.boundingBox(),peekBox=await page.locator('.qa-history-peek').boundingBox();
    assert.ok(Math.abs((tickBox.y+tickBox.height/2)-(peekBox.y+peekBox.height/2))<2,'tooltip is beside the hovered tick');
    await page.screenshot({path:path.join(output,`${engine}-tooltip-detail.png`),clip:{x:tickBox.x-4,y:peekBox.y-10,width:Math.min(340,1440-tickBox.x),height:peekBox.height+20}});
    await page.screenshot({path:path.join(output,`${engine}-wide-peek.png`)});
    await page.setViewportSize({width:1440,height:560});await last.hover();await sleep(80);
    const edge=await page.locator('.qa-history-peek').boundingBox();assert.ok(edge.y>=7&&edge.y+edge.height<=553,'tooltip stays within short viewport');
    await page.setViewportSize({width:1440,height:900});await sleep(80);
    // Indexed target is outside the initial batch: one direct, contiguous range read.
    await page.locator('.qa-history-tick').first().click();
    await expect(page.locator('[data-rag-message-id="q20"]')).toHaveCount(1);
    const jumpGap=()=>page.locator('[data-rag-message-id="q25"]').evaluate(node=>{
      const prior=node.previousElementSibling;
      const target=prior?.matches('.rag-time-divider, .rag-time-separator')?prior.querySelector('time'):node.querySelector(':scope > p');
      const bar=document.querySelector('.reader-toolbar-qa');
      return target.getBoundingClientRect().top-bar.getBoundingClientRect().bottom;
    });
    await expect.poll(async()=>Math.abs(await jumpGap()-16),{timeout:4000}).toBeLessThan(1);
    assert.equal(await page.locator('.is-history-located').count(),0,'tick jumps do not frame the message');
    await expect(page.locator('.back-to-top-control')).toBeHidden();
    assert.equal(reads.filter(url=>url.includes('around=')).length,1);
    const located=await page.locator('[data-rag-message-id="q25"]').evaluate(node=>({top:node.getBoundingClientRect().top, y:scrollY, headers:[...document.querySelectorAll('.reader-toolbar, .mobile-topbar, .reader-header')].map(h=>({cls:h.className,top:h.getBoundingClientRect().top,bottom:h.getBoundingClientRect().bottom}))}));
    await fs.writeFile(path.join(output,engine+'-geometry.json'),JSON.stringify(located));await page.screenshot({path:path.join(output,engine+'-located.png')});
    await page.locator('[data-rag-message-id="q25"]').evaluate(node=>{
      const date=document.createElement('div');date.dataset.syntheticJumpTime='true';
      date.className='rag-time-separator';
      const time=document.createElement('time');time.textContent='10月24日 19:25';date.append(time);node.before(date);
    });
    await page.locator('.qa-history-tick').first().click();await expect.poll(async()=>Math.abs(await jumpGap()-16),{timeout:4000}).toBeLessThan(1);
    await page.screenshot({path:path.join(output,engine+'-located-time.png')});
    await page.locator('[data-synthetic-jump-time]').evaluate(node=>node.remove());
    assert.equal(await page.locator('.qa-history-tick').count(),30);
    assert.ok((await page.locator('.qa-history-tick').first().getAttribute('aria-label')).includes('26'),'old loaded questions do not replace recent index');
    // Keep the same question visible while loading both previous pages.
    const afterLayout=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))));
    const prepend=async (id,previous)=>{
      const question=page.locator(`[data-rag-message-id="${id}"]`);
      await question.evaluate(node=>scrollTo(0,scrollY+node.getBoundingClientRect().top-180));
      await question.hover({force:true});await page.mouse.wheel(0,-1);
      await expect(page.locator(`[data-rag-message-id="${previous}"]`)).toHaveCount(1);
      const top=()=>question.evaluate(node=>node.getBoundingClientRect().top);
      await expect.poll(async()=>Math.abs(await top()-180),{timeout:2000}).toBeLessThan(8);
      await afterLayout();
      const settled=await top();
      assert.ok(Math.abs(settled-180)<8,`prepend preserves reading anchor: ${settled}`);
      return settled;
    };
    const anchorTop=await prepend('q20','q10');
    const nextAnchorTop=await prepend('q10','q0');
    await page.screenshot({path:path.join(output,`${engine}-wide-prepend.png`)});
    await renameKeepingWindow('prepended');
    await page.getByRole('button',{name:'折叠问答历史',exact:true}).click();await sleep(180);
    await expect(page.locator('.qa-history-rail')).toBeVisible();
    await page.getByRole('button',{name:'展开问答历史',exact:true}).click();await sleep(180);
    await expect(page.locator('.qa-history-rail')).toBeVisible();
    // Invoke the real module handlers without Playwright first scrolling the topbar into view.
    const remembered=await page.evaluate(()=>{const node=[...document.querySelectorAll('[data-rag-message-id]')].find(n=>n.getBoundingClientRect().bottom>80);return {y:scrollY,id:node.dataset.ragMessageId,top:node.getBoundingClientRect().top};});
    await page.getByRole('button',{name:'随记',exact:true}).evaluate(node=>node.click());
    await expect(page.locator('.qa-history-rail')).toBeHidden();
    await page.getByRole('button',{name:'问答',exact:true}).evaluate(node=>node.click());
    await expect(page.locator('.workspace-transition-snapshot')).toHaveCount(0,{timeout:3000});
    await expect.poll(()=>page.evaluate(id=>[...document.querySelectorAll('[data-rag-message-id]')].find(n=>n.dataset.ragMessageId===id)?.getBoundingClientRect().top,remembered.id),{timeout:3000}).toBeCloseTo(remembered.top,0);
    // A delayed scroll from the briefly opened notes view must not reset this page.
    await afterLayout();
    const returned=await page.evaluate(id=>({y:scrollY,top:[...document.querySelectorAll('[data-rag-message-id]')].find(n=>n.dataset.ragMessageId===id)?.getBoundingClientRect().top}),remembered.id);
    await fs.writeFile(path.join(output,engine+'-module.json'),JSON.stringify({remembered,returned}));
    assert.ok(Math.abs(returned.top-remembered.top)<8,'module return preserves reading position: '+JSON.stringify({remembered,returned}));
    // Missing-server optional history API remains backward compatible (full GET still exists).
    const complete=await context.request.get(`${base}/api/rag/sessions/${session.id}`);assert.equal((await complete.json()).session.messages.length,110);
    const draft=page.getByRole('textbox',{name:'输入知识库问题',exact:true});
    await draft.fill('这条依据是怎么核对的？');
    const answer=page.locator('[data-rag-message-id="a20"]'), other=page.locator('[data-rag-message-id="a21"]');
    await answer.locator('.rag-list-toggle').click();
    await answer.locator('[data-rag-source="S4"] .rag-citation').click();
    const hit=page.locator('mark.answer-hit:visible'), back=page.getByRole('button',{name:'返回问答',exact:true});
    for (const [article, occurrence, sentence] of [[answer,1,evidence[1]], [other,0,evidence[2]], [answer,0,evidence[0]]]) {
      const marker=article.getByRole('button',{name:'查看来源 S1',exact:true}).nth(occurrence);
      await marker.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'})); await sleep(180);
      const top=await marker.evaluate(node=>node.getBoundingClientRect().top);
      await marker.click(); await expect(hit).toHaveText(sentence);
      await back.click(); await expect(page.locator('.workspace-transition-snapshot')).toHaveCount(0);
      await expect.poll(()=>marker.evaluate(node=>node.getBoundingClientRect().top)).toBeCloseTo(top,0);
      await expect(answer.locator('[data-rag-source="S4"] .rag-citation-detail')).toHaveCount(1);
      await expect(other.locator('.rag-citation-entry')).toHaveCount(3);
      await expect(draft).toHaveValue('这条依据是怎么核对的？');
    }
    const changed=answer.getByRole('button',{name:'查看来源 S2',exact:true});
    await changed.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
    await changed.click();
    const verify=page.getByRole('dialog',{name:'核实来源'});
    await expect(verify).toContainText('仅在旧日志中出现的内容。');
    await verify.getByRole('button',{name:'查看当前原文'}).click();
    await expect(back).toBeVisible(); await expect(hit).toHaveCount(0);
    await back.click(); await expect(page.locator('.workspace-transition-snapshot')).toHaveCount(0);
    await expect(draft).toHaveValue('这条依据是怎么核对的？');
    await page.setViewportSize({width:390,height:844}); await sleep(200);
    await expect(page.locator('.qa-history-rail')).toBeHidden();
    await page.evaluate(()=>scrollBy(0,-600)); await sleep(200);
    await expect(page.getByRole('button',{name:/^返回顶部/})).toBeHidden();
    const overflow=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,wide:[...document.querySelectorAll('body *')].filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,12).map(n=>({tag:n.tagName,cls:n.className,right:n.getBoundingClientRect().right}))}));
    await fs.writeFile(path.join(output,engine+'-overflow.json'),JSON.stringify(overflow));
    assert.ok(overflow.scroll<=overflow.width,JSON.stringify(overflow));
    await page.screenshot({path:path.join(output,`${engine}-narrow.png`)});
    assert.deepEqual(errors,[]);results.push({engine,reads,anchorTop,nextAnchorTop,errors});
    await context.close(); await browser.close(); browser=null;
  }
} catch(error){await fs.writeFile(path.join(output,'failure.txt'),error.stack);throw error;}
finally { if(browser)await browser.close();app.kill();await fs.writeFile(path.join(output,'server.log'),log);await fs.writeFile(path.join(output,'results.json'),JSON.stringify(results,null,2)); }
