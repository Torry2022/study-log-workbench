import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBrowserScope } from './browser-scope.mjs';

test('citations disclose, locate and keep source navigation inside the matching answer', async () => {
 const browser=await createBrowserScope();
 try {
  for(const width of [390,1024]) for(const motion of ['reduce','no-preference']) {
   const page=await browser.newPage({viewport:{width,height:700},reducedMotion:motion});
   await page.goto(new URL('../../entry/src/main/resources/rawfile/markdown/index.html',import.meta.url).href);
   await page.evaluate(async()=>{
    window.readerFrames={bottomInsetReady:()=>{},qaLayoutChange:()=>{}};
    window.payload=[{id:'q',role:'user',content:'合成问题'},{id:'a',role:'assistant',status:'complete',content:'引用 {{study-log-citation:S4|2026-01-04|0|topic}}\n\n'+Array.from({length:30},(_,i)=>`合成段落${i}：内容用于检查滚动。`).join('\n\n'),citations:Array.from({length:5},(_,i)=>({sourceId:`S${i+1}`,date:`2026-01-0${i+1}`,heading:'topic',excerpt:'合成原文'})),versions:['v1','v2'],versionIndex:0}];
    await window.renderMarkdown(JSON.stringify(window.payload),'','light','qa');
   });
   const rows=page.locator('.qa-sources details');assert.equal(await rows.count(),5);assert.equal(await rows.filter({visible:true}).count(),3);
   await page.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await page.locator('.qa-sources-toggle').click();assert.equal(await rows.filter({visible:true}).count(),5);await page.waitForTimeout(350);assert.ok(await page.evaluate(()=>document.documentElement.scrollHeight-innerHeight-scrollY)<4);
   await page.locator('.qa-sources-toggle').click();assert.equal(await rows.filter({visible:true}).count(),3);
   const direct=await page.locator('[data-citation-link]').getAttribute('href');
   assert.equal(direct,'study-log://qa-answer?id=a&action=source&target=S4%3A-1%3A0');
   await page.locator('.qa-sources-toggle').click();
   await rows.nth(3).locator('summary').click();
   assert.equal(await rows.nth(3).locator('.qa-source-detail a').getAttribute('href'),direct);
   assert.equal(await page.locator('.qa-version-count').innerText(),'1 / 2');
   assert.match(await page.getByLabel('下一个回答版本').getAttribute('href'),/action=version.*target=v2/);
   await page.evaluate(()=>window.renderMarkdown(JSON.stringify(window.payload),'','light','qa'));assert.equal(await page.locator('.qa-sources details').nth(3).isVisible(),true);
   await page.evaluate(()=>{ window.payload[1]={...window.payload[1],id:'a2',versionIndex:1};return window.renderMarkdown(JSON.stringify(window.payload),'','light','qa') });
   assert.equal(await page.locator('.qa-version-count').innerText(),'2 / 2');assert.equal(await page.locator('.qa-sources details').filter({visible:true}).count(),3);
   await page.close();
  }
 } finally { await browser.close(); }
});

test('answer version, repeated source numbers, open disclosure and the tapped sentence survive a re-render', async () => {
  const browser = await createBrowserScope();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
    await page.goto(new URL('../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
    await page.evaluate(async () => {
      window.readerFrames = { qaFollowStopped() {}, qaGeometryChange() {}, bottomInsetReady() {}, qaLayoutChange() {} };
      const ref = '{{study-log-citation:S1|2026-01-03|1|标题}}';
      const citations = [{ sourceId: 'S1', date: '2026-01-03', heading: '标题', excerpt: '第一句。第二句。' }];
      window.payload = [
        { id: 'earlier', role: 'assistant', content: '原文“第一句”' + ref + '\n\n' + '段落。\n\n'.repeat(18), citations },
        { id: 'selected', role: 'assistant', content: '原文“第一句”' + ref + '，原话“第二句”' + ref + '\n\n' + '段落。\n\n'.repeat(18), citations }
      ];
      window.redraw = () => window.renderMarkdown(JSON.stringify(window.payload), '', 'light', 'qa');
      await redraw();
      document.querySelector('details').open = true;
      document.addEventListener('click', event => event.preventDefault());
    });
    const links = page.locator('[data-citation-link]');
    assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => decodeURIComponent(node.href.split('?')[1]))), [
      'id=earlier&action=source&target=S1:0:3', 'id=selected&action=source&target=S1:0:3', 'id=selected&action=source&target=S1:4:3'
    ]);
    const hit = links.nth(2);
    await hit.click();
    const before = await hit.boundingBox();
    await page.evaluate(async () => {
      payload[0].content += '\n\n更多内容。\n\n更多段落。';
      await redraw();
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    assert.ok(Math.abs((await hit.boundingBox()).y - before.y) < 3);
    assert.equal(await page.locator('details').first().evaluate(node => node.open), true);
  } finally { await browser.close(); }
});

test('sources verify the whole excerpt and only mark a unique original sentence, independent of section number', async () => {
  const browser = await createBrowserScope();
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 700 } });
    await page.goto(new URL('../../entry/src/main/resources/rawfile/markdown/index.html', import.meta.url).href);
    const open = async (body, excerpt, quote = '', title = '同名') => page.evaluate(async ([body, excerpt, quote, title]) => {
      window.readerDocumentKey = '2026-01-03';
      await window.renderMarkdown(body, '', 'light', 'log');
      const ok = window.readerSearch.citation(body, JSON.stringify([excerpt, quote]), title);
      return { ok, marked: Array.from(document.querySelectorAll('#reader mark')).map(node => node.textContent).join(''),
        notice: document.querySelector('.search-section').textContent, excerpt: document.querySelector('#reader-search code').textContent };
    }, [body, excerpt, quote, title]);
    const body = '### 同名\n\n其他段落。\n\n### 新标题\n\n前置条件。\n\n**实际**使用`item_key`。';
    const excerpt = '前置条件。 实际使用item_key。';
    const result = await open(body, excerpt, '实际使用item_key');
    assert.equal(result.ok, true);
    assert.equal(result.marked, '实际使用item_key');
    assert.match(result.notice, /小节已变化/);
    const repeated = await open(body + '\n\n实际使用item_key。', excerpt, '实际使用item_key');
    assert.equal(repeated.ok, false);
    assert.match(repeated.notice, /多处/);
    assert.equal(repeated.excerpt, excerpt);
    const changed = await open(body.replace('前置', '不同'), excerpt, '实际使用item_key');
    assert.equal(changed.marked, '');
    assert.match(changed.notice, /未能完全对应/);
    assert.equal(changed.excerpt, excerpt);
    assert.equal((await open(body, excerpt, null)).ok, false, 'unverified quotes do not fall back to another passage');
    assert.equal((await open(body, 'itemkey')).ok, false);
    const list = '* [资料说明](https://example.org/)\n* **`item_key`** 对应的字段。';
    assert.equal((await open(list, '资料说明 item_key 对应的字段。')).ok, true);
    assert.equal((await open(list, '[资料说明](https://other.example/)')).ok, false);
    assert.equal((await open(body, 'item_Key')).ok, false);
    assert.match((await open(body, '')).notice, /没有保存摘录/);
    assert.equal((await open('正常段落。', '## 2026-01-03\n\n正常段落。', '', '')).ok, true);
    await page.evaluate(() => document.querySelector('[data-close]').click());
    assert.equal(await page.locator('#reader mark').count(), 0);
  } finally { await browser.close(); }
});
