import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {workspacePage} from './workspace-test.mjs';
const require=createRequire(new URL('../../study-log-web/package.json',import.meta.url));
const er=createRequire(new URL('./package.json',import.meta.url));
const {_electron:electron,expect}=require('@playwright/test');
const evidence=path.resolve('.local',`connection-layout-${Date.now()}`);await fs.mkdir(evidence);
const launch=async profile=>{const env={...process.env,STUDY_LOG_DESKTOP_PROFILE:profile};delete env.ELECTRON_RUN_AS_NODE;return electron.launch({executablePath:process.argv[2]||er('electron'),args:process.argv[2]?[]:[path.resolve('ops/electron')],env});};
const close=async app=>{const closed=app.waitForEvent('close',{timeout:60000});await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.close()));await closed;};
const chooser=async app=>{await expect.poll(()=>app.context().pages().some(p=>p.url().includes('connection.html'))).toBe(true);return app.context().pages().find(p=>p.url().includes('connection.html'));};
const profile=await fs.mkdtemp(path.join(os.tmpdir(),'connection-layout-'));
const selectedRoot=await fs.mkdtemp(path.join(os.tmpdir(),'selected-study-data-'));
const invalidRoot=await fs.mkdtemp(path.join(os.tmpdir(),'unrelated-data-'));await fs.writeFile(path.join(invalidRoot,'keep.txt'),'synthetic unrelated file');
const pick=async(app,page,result)=>{await app.evaluate(({dialog},result)=>{dialog.showOpenDialog=async()=>result;},result);await page.getByRole('button',{name:'选择文件夹',exact:true}).click();await expect(page.locator('#choose-directory')).toBeEnabled();};
let app=await launch(profile);
try{
 const setup=await chooser(app);
 assert.equal(await app.evaluate(({nativeTheme})=>nativeTheme.themeSource),'system');
 await expect(setup.getByRole('heading',{name:'选择使用方式'})).toBeVisible();
 await setup.getByText('在这台电脑使用').click();
 await expect(setup.locator('#root')).toHaveValue('');
 const next=setup.getByRole('button',{name:'继续',exact:true});
 await expect(next).toBeDisabled();
 assert.equal(await fs.stat(path.join(profile,'instance')).catch(()=>null),null,'no instance created before choice');
 if(process.argv[2]){
  const bundledRoot=path.join(path.dirname(process.argv[2]),'my-records');
  await pick(app,setup,{canceled:false,filePaths:[bundledRoot]});
  await expect(setup.locator('#notice')).toContainText('程序目录');
  await expect(setup.locator('#root')).toHaveValue('');await expect(next).toBeDisabled();
 }
 await pick(app,setup,{canceled:false,filePaths:[invalidRoot]});await expect(setup.locator('#notice')).toHaveText('此文件夹已有其他文件。请选择空文件夹，或原有学习记录的保存位置。');await expect(setup.locator('#root')).toHaveValue('');await expect(next).toBeDisabled();assert.equal(await fs.readFile(path.join(invalidRoot,'keep.txt'),'utf8'),'synthetic unrelated file');
 await pick(app,setup,{canceled:false,filePaths:[selectedRoot]});await expect(setup.locator('#root')).toHaveValue(selectedRoot);assert.deepEqual(await fs.readdir(selectedRoot),[],'picker does not initialize directory');
 await pick(app,setup,{canceled:true,filePaths:[]});await expect(setup.locator('#root')).toHaveValue(selectedRoot);
 await next.click();
 await setup.getByRole('button',{name:'稍后设置'}).click();
 await expect.poll(()=>setup.isClosed(),{timeout:60000}).toBe(true);
 await workspacePage(app);
 await app.evaluate(({Menu})=>Menu.getApplicationMenu().items[0].submenu.items.find(i=>i.label==='使用方式…').click());
 const page=await chooser(app);await expect(page.locator('#root')).toHaveValue(selectedRoot);
 const resize=async(width,height)=>{
  const size=await app.evaluate(({BrowserWindow},[w,h])=>{
   const modal=BrowserWindow.getAllWindows().find(b=>b.isModal());
   modal.setContentSize(w,h);return modal.getContentSize();
  },[width,height]);
  // Windows rounds both frame edges. Chromium covers the client area in whole device pixels.
  const scale=await page.evaluate(()=>devicePixelRatio);
  const tolerance=Number.isInteger(scale)?1:2;
  assert.ok(Math.abs(size[0]-width)<=tolerance&&Math.abs(size[1]-height)<=tolerance,JSON.stringify({width,height,size,scale}));
  await expect.poll(()=>page.evaluate(()=>[visualViewport.width,visualViewport.height].map(n=>Math.round(n*devicePixelRatio))))
   .toEqual(size.map(n=>Math.ceil(n*scale)));
 };
 for(const theme of ['light','dark']){await app.evaluate(({nativeTheme},theme)=>nativeTheme.themeSource=theme,theme);await page.emulateMedia({colorScheme:theme});await expect.poll(()=>page.evaluate(()=>matchMedia('(prefers-color-scheme: dark)').matches)).toBe(theme==='dark');
  for(const width of [640,420]){await resize(width,520);
   let previous;
   for(const mode of ['local','remote']){await page.locator(`[value=${mode}]`).check();
    const geometry=await page.evaluate(()=>({
     height:visualViewport.height,scroll:document.documentElement.scrollHeight,
     main:document.querySelector('main').getBoundingClientRect().height,
     bottom:visualViewport.height-document.querySelector('footer').getBoundingClientRect().bottom,
     buttonTop:document.querySelector('[type=submit]').getBoundingClientRect().top
    }));
    assert.ok(Math.abs(geometry.main-geometry.height)<0.01);assert.ok(geometry.scroll<=geometry.height+1);
    assert.ok(Math.abs(geometry.bottom-24)<0.01,'footer has one 24px inset');
    if(previous){assert.equal(geometry.height,previous.height,'mode switching retains window height');assert.equal(geometry.buttonTop,previous.buttonTop,'mode switching retains button position');}previous=geometry;
    const logo=page.locator(theme==='dark'?'.logo-dark':'.logo-light');await expect(logo).toHaveCSS('opacity','1');await expect.poll(()=>logo.evaluate(e=>e.complete&&e.naturalWidth>0)).toBe(true);
    await page.screenshot({path:path.join(evidence,`${theme}-${width}-${mode}.png`)});
   }
  }
 }
 await resize(420,360);await page.locator('[value=remote]').check();
 const fields=page.locator('.fields');
 assert.ok(await fields.evaluate(e=>e.scrollHeight>e.clientHeight));
 await page.locator('[name=password]').focus();
 await expect(page.locator('[name=password]')).toBeInViewport({ratio:0.95});
 await expect(page.locator('[type=submit]')).toBeInViewport({ratio:1});
 const inset=await page.locator('[type=submit]').evaluate(e=>visualViewport.height-e.getBoundingClientRect().bottom);
 assert.ok(Math.abs(inset-12)<0.01,'compact footer has one 12px inset');
 await page.screenshot({path:path.join(evidence,'remote-small.png')});
 await page.getByRole('button',{name:'取消',exact:true}).click();await expect.poll(()=>page.isClosed()).toBe(true);
 const saved=JSON.parse(await fs.readFile(path.join(profile,'desktop.json'),'utf8'));assert.equal(saved.usageConfirmed,true);assert.equal(saved.root,selectedRoot);
}finally{await close(app);}
app=await launch(profile);
try{await expect.poll(()=>app.context().pages().some(p=>p.url().includes('connection.html')||/^https?:/.test(p.url())),{timeout:60000}).toBe(true);assert.equal(app.context().pages().some(p=>p.url().includes('connection.html')),false,'confirmed choice is remembered');}finally{await close(app);}
const legacy=await fs.mkdtemp(path.join(os.tmpdir(),'connection-legacy-'));
const old={root:path.join(legacy,'existing-instance'),webPort:45678,mode:'local'};
await fs.writeFile(path.join(legacy,'desktop.json'),JSON.stringify(old));app=await launch(legacy);
try{const page=await chooser(app);await expect(page.locator('#root')).toHaveValue(old.root);await pick(app,page,{canceled:false,filePaths:[selectedRoot]});await expect(page.locator('#root')).toHaveValue(selectedRoot);assert.deepEqual(JSON.parse(await fs.readFile(path.join(legacy,'desktop.json'),'utf8')),old,'opening/cancelling preserves old configuration');}finally{await close(app);}
await fs.writeFile(path.join(evidence,'report.json'),JSON.stringify({passed:true,checks:['fresh choice before instance creation','light/dark local/remote at 640/420','fixed height and button position across modes','system theme with existing light/dark logos','small window scrolls fields only','directory creation/existing/invalid/cancel','local confirmation persisted','reopen confirmed profile','legacy choice without configuration rewrite']}));console.log(evidence);
