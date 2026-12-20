import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { chromium, webkit, expect } from '@playwright/test';
import { initializeAiSettings, readAiSettings } from '../../ops/ai-settings.mjs';

async function checkClassificationReview(page) {
  const suggest = page.getByRole('button', { name: /AI 整理分类/ });
  const save = page.getByRole('button', { name: '保存分类', exact: true });
  const apply = page.getByRole('button', { name: '应用建议到草稿', exact: true });
  const writes = [];
  page.on('request', request => {
    if (request.method() === 'PUT' && request.url().endsWith('/api/taxonomy')) writes.push(request.postDataJSON());
  });
  await page.route('**/api/taxonomy/suggest', route => route.fulfill({ json: {
    snapshotVersion: null, proposedDomains: ['方法', '实践'], warnings: [],
    suggestions: ['合成记录', '合成练习'].map(tag => ({ tag, domain: '方法', confidence: 'medium' }))
  } }));
  await page.getByLabel('按状态筛选').selectOption('unclassified');
  await suggest.click();
  await expect(page.getByRole('checkbox', { name: /采纳建议/ })).toHaveCount(2);
  await expect(suggest).toBeHidden();
  await expect(save).toBeHidden();
  await expect(page.getByLabel('领域 合成记录', { exact: true })).toBeDisabled();
  await page.setViewportSize({ width: 320, height: 760 });
  const table = page.locator('.taxonomy-table-wrap');
  await expect.poll(() => table.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByLabel('建议领域 合成记录').selectOption('实践');
  await page.getByLabel('采纳建议 合成练习').uncheck();
  await apply.click();
  await expect(page.getByLabel('领域 合成记录', { exact: true })).toHaveValue('实践');
  await expect(page.getByLabel('领域 合成练习', { exact: true })).toHaveValue('其他');
  assert.equal(writes.length, 0);
  const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().endsWith('/api/taxonomy'));
  await save.click();
  const result = await saved;
  assert.equal(result.status(), 200);
  assert.deepEqual((await result.json()).taxonomy.mappings, { 合成记录: '实践' });
  await expect(page.getByText('分类已保存', { exact: true })).toBeVisible();
  await expect(page.locator('.taxonomy-ai-status')).not.toContainText('请点击“保存分类”');
  assert.equal(writes.length, 1);
}

async function checkRetry(page, notes) {
  const button = name => page.getByRole('button', { name, exact: true });
  const field = page.locator(notes ? '.notes-ai-results textarea[aria-label="正文"]' : '#writing-output').first();
  const routePattern = notes ? '**/api/notes/candidates' : '**/api/ai/generate';
  let calls = 0, release;
  const pending = new Promise(resolve => { release = resolve; });
  await page.route(routePattern, async route => {
    if (++calls === 2) await pending;
    const body = calls === 1 ? '初稿' : '';
    const candidate = { id: 'one', title: '标题', body, insight: '', sources: [], tags: [], newTags: [], evidence: [] };
    await route.fulfill({ json: { result: { model: 'fixture', warnings: [], documents: [], content: body, candidates: body ? [candidate] : [] } } });
  });
  await button(notes ? '提取随记' : '生成日志草稿').click();
  await expect(field).toHaveValue('初稿');
  await field.fill('已改过的内容');
  await button(notes ? '重新提取' : '生成日志草稿').click();
  await page.getByRole('alertdialog').getByRole('button', { name: notes ? '重新提取' : '重新生成', exact: true }).click();
  await expect.poll(() => calls).toBe(2);
  await expect(field).not.toBeEditable();
  release();
  await expect(field).toBeEditable();
  await expect(field).toHaveValue('已改过的内容');
  await page.unroute(routePattern);
}

const webRoot = path.resolve(import.meta.dirname, '..'), evidence = await fs.mkdtemp(path.join(os.tmpdir(), 'remote-settings-ui-'));
for (const [engineName, engine] of [['chromium', chromium], ['webkit', webkit]]) {
  const root = path.join(evidence, engineName), data = path.join(root, 'data'), config = path.join(root, 'config'); await fs.mkdir(data, { recursive: true }); await fs.mkdir(config);
  const id = crypto.randomUUID(), target = 'https://example.invalid/chat/completions', password = 'SyntheticOnlyPass42';
  await fs.writeFile(path.join(data, '.instance.json'), JSON.stringify({ schemaVersion: 1, id })); await fs.writeFile(path.join(data, '2026-10_学习日志.md'), '## 2026-10-06\n\n### 合成记录\n\n用于验证。\n\n### 合成练习\n\n第二个小节。\n');
  await initializeAiSettings({ root: config, instanceId: id, env: { CHAT_API_URL: target, CHAT_API_KEY: 'synthetic-original-key', CHAT_MODEL: 'original', RAG_CONTEXT_WINDOW_TOKENS: '150000' } });
  const reservation = http.createServer(); await new Promise(resolve => reservation.listen(0, '127.0.0.1', resolve)); const port = reservation.address().port; await new Promise(resolve => reservation.close(resolve));
  const origin = `http://127.0.0.1:${port}`, baseUrl = `${origin}/study-log`;
  const env = { ...process.env, LOG_ROOT: data, AI_SETTINGS_ROOT: config, APP_PASSWORD: password, SESSION_SECRET: crypto.randomBytes(32).toString('hex'), COOKIE_SECURE: 'false', AI_SETTINGS_REMOTE_WRITE_ENABLED: 'true', AI_SETTINGS_ALLOWED_ENDPOINTS: JSON.stringify([target]), AI_SETTINGS_PUBLIC_ORIGIN: origin, CHAT_API_KEY: '', STUDY_LOG_MCP_TOKEN: '' };
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(port)], { cwd: webRoot, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = ''; server.stderr.on('data', chunk => { output += chunk; });
  try {
    for (let i = 0; ; i++) { try { if ((await fetch(baseUrl)).ok) break; } catch {} if (i > 100 || server.exitCode !== null) throw Error(output); await new Promise(resolve => setTimeout(resolve, 100)); }
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); await page.goto(baseUrl);
      await page.getByLabel('访问密码').fill(password); await page.getByRole('button', { name: '登录', exact: true }).click();
      await page.getByRole('button', { name: '打开设置' }).click(); const dialog = page.getByRole('dialog', { name: '设置', exact: true });
      await dialog.getByRole('button', { name: 'AI 服务' }).click(); await expect(dialog.getByLabel('模型', { exact: true })).toHaveValue('original');
      const model = dialog.getByLabel('模型', { exact: true });
      const save = dialog.getByRole('button', { name: '保存设置', exact: true });
      await expect(save).toBeDisabled();
      const capacity = dialog.getByLabel('上下文容量', { exact: true });
      await expect(capacity).toHaveValue('150000');
      await model.fill('reverted');
      await expect(save).toBeEnabled();
      await expect(capacity).toHaveValue('');
      await model.fill('original');
      await expect(capacity).toHaveValue('150000');
      await expect(save).toBeDisabled();
      await model.fill('unsaved-model');
      const content = dialog.locator('.settings-dialog-content');
      await content.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await dialog.getByRole('button', { name: '外观', exact: true }).click();
      await expect.poll(() => content.evaluate(element => element.scrollTop)).toBe(0);
      await dialog.getByRole('button', { name: 'AI 服务' }).click();
      await expect(dialog.getByLabel('模型', { exact: true })).toHaveValue('unsaved-model');
      await expect.poll(() => content.evaluate(element => element.scrollTop)).toBe(0);
      let payload; await page.route('**/api/settings/ai', async route => { if (route.request().method() === 'PUT') payload = route.request().postDataJSON(); await route.continue(); });
      await dialog.getByLabel('API Key').fill('unused-draft-key'); await dialog.getByLabel('移除已保存的 Key').check();
      await dialog.getByRole('button', { name: '保存设置', exact: true }).click(); let confirm = page.getByRole('dialog', { name: '确认工作台密码' }); await confirm.getByLabel('访问密码').fill(password); await confirm.getByRole('button', { name: '确认', exact: true }).click();
      await expect(dialog.getByRole('status')).toContainText('设置已保存'); assert.equal(payload.keyAction, 'remove'); assert.equal('key' in payload, false); assert.equal((await readAiSettings(config, id)).values.CHAT_API_KEY, '');
      await page.unroute('**/api/settings/ai');
      await dialog.getByLabel('模型', { exact: true }).fill('lost-response-model');
      await page.route('**/api/settings/ai', async route => { if (route.request().method() === 'PUT') { await route.fetch(); await route.abort('failed'); } else await route.continue(); });
      await dialog.getByRole('button', { name: '保存设置', exact: true }).click(); confirm = page.getByRole('dialog', { name: '确认工作台密码' }); await confirm.getByLabel('访问密码').fill(password); await confirm.getByRole('button', { name: '确认', exact: true }).click();
      await expect(dialog.getByRole('status')).toContainText('无法确认保存结果'); assert.equal((await readAiSettings(config, id)).values.CHAT_MODEL, 'lost-response-model');
      const receipts = await page.evaluate(() => JSON.stringify(sessionStorage)); assert.ok(!receipts.includes('unused-draft-key')); assert.ok(!receipts.includes('SyntheticOnlyPass42'));
      await page.unroute('**/api/settings/ai'); await dialog.getByRole('button', { name: '关闭设置' }).click(); await page.getByRole('button', { name: '放弃并关闭' }).click(); await expect(dialog).toBeHidden();
      await page.getByRole('button', { name: '打开设置' }).click(); await dialog.getByRole('button', { name: 'AI 服务' }).click(); await dialog.getByRole('button', { name: '核对最新设置' }).click(); await expect(dialog.getByRole('status')).toContainText('已确认设置保存成功');
      await page.waitForTimeout(250); await page.screenshot({ path: path.join(root, 'settings.png') });
      await dialog.getByRole('button', { name: '关闭设置' }).click(); await expect(dialog).toBeHidden();
      const material = page.getByPlaceholder('粘贴笔记、代码片段、课程内容或项目进展');
      if (!await material.isVisible()) await page.getByRole('button', { name: 'AI生成', exact: true }).first().click();
      await material.fill('保存设置后保留的合成学习材料');
      await page.getByRole('button', { name: '设置 AI 服务', exact: true }).first().click();
      await expect(dialog.getByLabel('模型', { exact: true })).toHaveValue('lost-response-model');
      let readiness = 'normal', capabilityReads = 0, updates = 0;
      await page.route('**/api/capabilities', async route => {
        capabilityReads++;
        if (readiness === 'fail') return route.fulfill({ status: 503, json: { error: 'synthetic-readiness-failure' } });
        const response = await route.fetch(), json = await response.json();
        if (readiness === 'ready') {
          for (const key of ['aiWriting', 'aiHighlighting', 'aiNoteExtraction', 'aiTaxonomy']) json.features[key].configured = true;
          json.aiConfiguration.provider.configured = true;
          json.aiConfiguration.provider.issues = [];
          json.aiConfiguration.writing = { configured: true, issues: [] };
        }
        await route.fulfill({ response, json });
      });
      await page.route('**/api/settings/ai', async route => { if (route.request().method() === 'PUT') updates++; await route.continue(); });
      const saveModel = async model => {
        const field = dialog.getByLabel('模型', { exact: true });
        await field.click(); await field.fill(model);
        await expect(field).toHaveValue(model);
        await dialog.getByRole('button', { name: '保存设置', exact: true }).click();
        const prompt = page.getByRole('dialog', { name: '确认工作台密码' });
        await prompt.getByLabel('访问密码').fill(password); await prompt.getByRole('button', { name: '确认', exact: true }).click();
      };
      readiness = 'fail'; await saveModel('saved-but-readiness-failed');
      await expect(dialog.getByRole('alert')).toContainText('设置已保存，功能状态暂未更新');
      await expect(dialog).toBeVisible(); assert.equal(updates, 1);
      await expect(dialog.getByLabel('模型', { exact: true })).toBeEnabled();
      readiness = 'ready'; const before = capabilityReads; await saveModel('feature-return-model');
      await expect(dialog).toBeHidden(); await expect(material).toHaveValue('保存设置后保留的合成学习材料');
      await expect.poll(() => capabilityReads - before).toBeGreaterThanOrEqual(2);
      assert.equal(updates, 2); await expect(page.getByRole('button', { name: '生成日志草稿', exact: true })).toBeEnabled();
      await page.screenshot({ path: path.join(root, 'feature-return.png') });
      const recheck = async button => {
        await expect(button).toBeEnabled();
        readiness = 'fail';
        await page.evaluate(() => window.dispatchEvent(new Event('study-log:ai-settings-saved')));
        const notice = page.locator('.feature-availability:visible').first();
        await expect(notice).toContainText('暂时无法检查 AI 服务');
        await expect(button).toBeDisabled();
        readiness = 'ready';
        await notice.getByRole('button', { name: '重新检查', exact: true }).click();
        await expect(button).toBeEnabled();
      };
      await recheck(page.getByRole('button', { name: '生成日志草稿', exact: true }));
      await expect(material).toHaveValue('保存设置后保留的合成学习材料');
      await checkRetry(page, false);
      await page.getByRole('button', { name: '重点标注', exact: true }).first().click();
      await recheck(page.getByRole('button', { name: '标注重点', exact: true }));
      await page.goto(baseUrl + '?view=notes');
      await page.getByRole('button', { name: 'AI提取', exact: true }).click();
      await page.getByLabel('提取随记材料文件').setInputFiles({ name: 'sample.txt', mimeType: 'text/plain', buffer: Buffer.from('合成材料') });
      await recheck(page.getByRole('button', { name: '提取随记', exact: true }));
      await checkRetry(page, true);
      await page.goto(baseUrl + '?view=stats');
      await page.getByRole('button', { name: '分类管理', exact: true }).click();
      await recheck(page.getByRole('button', { name: /AI 整理分类/ }));
      await checkClassificationReview(page);
      await page.unroute('**/api/capabilities'); await page.unroute('**/api/settings/ai');
    } finally { await browser.close(); }
  } finally { server.kill(); }
}
console.log(`Remote settings UI passed: ${evidence}`);
