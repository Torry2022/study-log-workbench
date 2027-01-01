import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import net from "node:net";
import { listenLoopbackHttp } from "../loopback-http.mjs";
import { fork } from "node:child_process";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { initialize, acquireInstanceLock, assertNoLinks, upgradeDefaultPrompts } from "../instance.mjs";
import { validateServiceEnvironment } from "../service.mjs";
import { backupInstance, verifyArchive, restoreInstance } from "../archive.mjs";
import { atomicPrivateFile, privateDirectory, privateFile, runtimeEnvironment } from "./security.mjs";
import { desktopOwnership, registerDesktopWorker, recoverDesktopLock } from "./recovery.mjs";
import { initializeAiSettings, readAiSettings, saveAiSettings, aiSettingsSummary } from "../ai-settings.mjs";
import { aiSettingsFields } from "../../study-log-web/lib/ai-settings-schema.mjs";
import { remoteSafeFetch } from "../../study-log-web/lib/ai-outbound.mjs";

const worker = fileURLToPath(new URL("./worker.mjs", import.meta.url));
const inside = (root, value) => { const relative = path.relative(root, value); return !relative || (!relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative)); };
const errorText = "上次运行未正常结束，暂时无法打开。请按维护说明检查服务和文件状态，不要删除学习记录。";

/** Local, explicit user-initiated check. It never includes learning records. */
export async function probeAiDraft({ action, endpoint, model, key, signal, transport = fetch }) {
  if (!['models', 'test'].includes(action) || typeof endpoint !== 'string' || typeof model !== 'string' || typeof key !== 'string' || !key || /[^\x21-\x7e]/.test(key)) throw Error('请填写有效的服务地址和 API Key');
  let url; try { url = new URL(endpoint); } catch { throw Error('请输入完整接口地址'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash || /[\s\\]/.test(endpoint)) throw Error('模型接口地址无效');
  if (action === 'models' && endpoint !== 'https://api.deepseek.com/chat/completions') throw Error('此服务请手动填写模型名称');
  if (action === 'test' && (!model.trim() || /[\u0000-\u001f\u007f]/.test(model))) throw Error('请填写有效的模型名称');
  const target = action === 'models' ? 'https://api.deepseek.com/models' : endpoint;
  let response;
  try { response = await transport(target, { method: action === 'models' ? 'GET' : 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    ...(action === 'test' ? { body: JSON.stringify({ model: model.trim(), messages: [{ role: 'user', content: '请回复 OK。' }], max_tokens: 8, stream: false }) } : {}) }); }
  catch { throw Error('无法连接模型服务，请检查配置后重试'); }
  if (!response.ok || !response.body) { await response.body?.cancel(); throw Error('模型服务未通过检查，请核对配置'); }
  const reader = response.body.getReader(), chunks = []; let size = 0;
  try { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.byteLength; if (size > 262144) throw Error('模型服务返回内容过长'); chunks.push(value); } }
  catch (error) { if (error?.message === '模型服务返回内容过长') throw error; throw Error('模型服务响应中断，请重试'); }
  finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
  let result; try { result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); } catch { throw Error('模型服务返回了无效响应'); }
  if (action === 'models') {
    if (!Array.isArray(result?.data)) throw Error('模型服务返回了无效模型列表');
    return { models: result.data.slice(0, 200).map(item => item?.id).filter(id => typeof id === 'string' && id.length > 0 && id.length <= 128 && !/[\u0000-\u001f\u007f]/.test(id)) };
  }
  if (typeof result?.choices?.[0]?.message?.content !== 'string' || !result.choices[0].message.content.trim()) throw Error('模型没有返回有效内容');
  return { ok: true };
}

export async function availablePort(preferred = 0) {
  const server = net.createServer();
  const port = await listenLoopbackHttp(server, preferred);
  await new Promise(resolve => server.close(resolve));
  return port;
}

function launch(kind, location, env, options) {
  const child = fork(options.worker ?? worker, [kind, location], {
    execPath: options.node ?? process.execPath, execArgv: [], env: runtimeEnvironment(env), windowsHide: true,
    stdio: ["ignore", "pipe", "pipe", "ipc"]
  });
  // Runtime output can contain provider details. Do not echo it into the UI or log.
  child.stdout.resume(); child.stderr.resume();
  const ended = new Promise(resolve => { child.once("error", () => {}); child.once("close", (code, signal) => resolve({ code, signal })); });
  const ready = new Promise((resolve, reject) => {
    child.on("message", message => { if (message?.type === "ready") resolve(); });
    ended.then(() => reject(new Error(`${kind === "web" ? "工作台" : "检索服务"}启动失败，请检查端口、目录和安装包`)));
  });
  ready.catch(() => {});
  const stop = async () => {
    if (child.connected) child.send({ type: "stop" }, () => {});
    const result = await ended;
    if (result.code !== 0 || result.signal) throw new Error(errorText);
  };
  return { child, ready, ended, stop };
}

function serializeEnvironment(values) {
  return Object.entries(values).map(([key, value]) => {
    if (!/^[A-Z_][A-Z0-9_]*$/.test(key) || /[\r\n\0]/.test(value)) throw new Error("配置包含不支持的字符");
    const quote = !value.includes("'") ? "'" : !value.includes("`") ? "`" : !value.includes('"') && !/\\[nr]/.test(value) ? '"' : null;
    if (!quote) throw new Error("配置不能同时包含三种引号");
    return `${key}=${quote}${value}${quote}`;
  }).join("\n") + "\n";
}

export class DesktopManager {
  constructor({ packageRoot, webRoot = path.join(packageRoot, "web"), mcpRoot = path.join(packageRoot, "mcp"), node, worker: customWorker, webPort = 0, mcpPort = 0 } = {}) {
    this.packageRoot = path.resolve(packageRoot); this.webRoot = webRoot; this.mcpRoot = mcpRoot;
    this.workerOptions = { node, worker: customWorker }; this.ports = { web: webPort, mcp: mcpPort };
    this.root = null; this.state = "stopped"; this.issue = ""; this.processes = []; this.url = null; this.queue = Promise.resolve();
    this.deploymentAi = null; this.deploymentPreviewId = null; this.aiOutboundPolicy = {};
  }
  status() { return { state: this.state, root: this.root, url: this.url, issue: this.issue }; }
  operation(work) {
    const result = this.queue.then(work); this.queue = result.catch(() => {}); return result;
  }
  async rootPath(value) {
    if (typeof value !== "string" || !path.isAbsolute(value)) throw new Error("请选择保存位置的绝对路径");
    const root = path.resolve(value);
    if (inside(this.packageRoot, root) || inside(root, this.packageRoot)) throw new Error("请选择其他保存位置，不能使用程序目录、它的子目录或上级目录。");
    await assertNoLinks(root); return root;
  }
  async inspect(value) {
    const root = await this.rootPath(value);
    const stat = await fs.stat(root).catch(error => { if (error.code === "ENOENT") return null; throw error; });
    if (!stat) return { root, kind: "new" };
    if (!stat.isDirectory()) return { root, kind: "invalid", message: "请选择文件夹，不能使用文件作为保存位置。" };
    const entries = await fs.readdir(root);
    if (!entries.length) return { root, kind: "new" };
    try {
      const identityFile = path.join(root, "data", ".instance.json");
      await assertNoLinks(identityFile);
      const identity = JSON.parse(await fs.readFile(identityFile, "utf8"));
      if (identity.schemaVersion !== 1 || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(identity.id)) throw new Error();
      await this.readEnvironment(root);
    } catch { return { root, kind: "invalid", message: "此文件夹已有其他文件。请选择空文件夹，或原有学习记录的保存位置。" }; }
    const lock = await fs.lstat(path.join(root, "data", ".instance-operation.lock")).catch(error => { if (error.code === "ENOENT") return null; throw error; });
    if (lock && !(root === this.root && this.state === "running")) return { root, kind: "invalid", message: "此保存位置可能仍在使用，或上次运行未正常结束。请先关闭正在使用它的工作台；仍无法打开时，请按维护说明检查，不要删除文件。" };
    return { root, kind: "existing" };
  }
  async readEnvironment(root = this.root) {
    if (!root) throw new Error("请先选择保存位置，并创建或打开学习记录");
    await assertNoLinks(path.join(root, ".env"));
    const env = parseEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
    await validateServiceEnvironment({ ...env, LOG_ROOT: path.join(root, "data") }); return env;
  }
  async select({ root, create = false, password }) {
    if (this.state !== "stopped") throw new Error("请先停止当前工作台");
    root = await this.rootPath(root);
    if (!create) await recoverDesktopLock(path.join(root, "data"));
    const inspected = await this.inspect(root);
    root = inspected.root;
    if (inspected.kind !== (create ? "new" : "existing")) throw new Error(inspected.message || (create ? "创建学习记录需要空文件夹；此处已有记录，请直接打开。" : "此文件夹尚无学习记录，请先创建。"));
    if (create) {
      if (typeof password !== "string" || password.trim().length < 12 || /[\r\n\0]/.test(password) || /^(?:change-me|replace-|dev-session-secret)/i.test(password)) throw new Error("访问密码至少 12 个字符，不能包含换行或使用占位密码");
      serializeEnvironment({ APP_PASSWORD: password });
      if ((await fs.readdir(root).catch(error => { if (error.code === "ENOENT") return []; throw error; })).length) throw new Error("创建学习记录需要空文件夹；已有学习记录请直接打开");
      await privateDirectory(root);
      await initialize(root);
      const env = parseEnv(await fs.readFile(path.join(root, ".env"), "utf8"));
      env.APP_PASSWORD = password;
      await atomicPrivateFile(path.join(root, ".env"), serializeEnvironment(env));
    }
    const old = this.root; this.root = root;
    try {
      await this.readEnvironment();
      const release = await acquireInstanceLock(path.join(root, "data"), "desktop-open"); await release();
    } catch (error) { this.root = old; throw error; }
    this.deploymentAi = null; this.deploymentPreviewId = null; this.issue = ""; return this.status();
  }
  async historyConfiguration() {
    const env = await this.readEnvironment();
    const days = Number(env.LOG_HISTORY_DAYS || 0);
    return { enabled: env.LOG_HISTORY_ENABLED !== "false", days: [0, 30, 90, 180, 365].includes(days) ? days : 0 };
  }
  async configureHistory({ enabled, days }) {
    if (this.state !== "stopped") throw new Error("请先停止工作台再修改历史版本设置");
    if (typeof enabled !== "boolean" || ![0, 30, 90, 180, 365].includes(days)) throw new Error("历史版本设置无效");
    const release = await acquireInstanceLock(path.join(this.root, "data"), "desktop-config");
    try {
      const env = await this.readEnvironment();
      env.LOG_HISTORY_ENABLED = String(enabled); env.LOG_HISTORY_DAYS = String(days);
      await atomicPrivateFile(path.join(this.root, ".env"), serializeEnvironment(env));
    } finally { await release(); }
    return this.historyConfiguration();
  }
  async aiSettingsContext() {
    const env = await this.readEnvironment();
    const root = path.join(this.root, "config");
    const marker = path.join(this.root, "data", ".ai-settings-migrated");
    const settingsFile = path.join(root, "ai-settings.json");
    await assertNoLinks(marker); await assertNoLinks(settingsFile);
    const marked = await fs.lstat(marker).catch(error => { if (error.code === "ENOENT") return null; throw error; });
    const existing = await fs.lstat(settingsFile).catch(error => { if (error.code === "ENOENT") return null; throw error; });
    if (marked && !existing) throw new Error("模型设置文件缺失，请检查工作台配置");
    if (!marked) {
      try { await fs.writeFile(marker, "1\n", { flag: "wx", mode: 0o600 }); }
      catch (error) { if (error.code !== "EEXIST") throw error; }
    }
    await privateDirectory(root);
    const identity = JSON.parse(await fs.readFile(path.join(this.root, "data", ".instance.json"), "utf8"));
    await initializeAiSettings({ root, instanceId: identity.id, env });
    return { root, instanceId: identity.id };
  }
  async configuration() {
    const { root, instanceId } = await this.aiSettingsContext();
    return aiSettingsSummary(await readAiSettings(root, instanceId));
  }
  async configure({ apiUrl = "", model = "", lightModel, contextWindowTokens, thinking, apiKey, clearKey = false, expectedRevision, expectedInstanceId, operationId }) {
    if (!this.root) throw new Error("请先选择保存位置，并创建或打开学习记录");
    if (!["stopped", "running"].includes(this.state)) throw new Error("工作台正在操作中，请稍后重试");
    if (typeof apiUrl !== "string" || typeof model !== "string" || (lightModel !== undefined && typeof lightModel !== "string") || (contextWindowTokens !== undefined && typeof contextWindowTokens !== "string") || (thinking !== undefined && typeof thinking !== "string") || (apiKey !== undefined && typeof apiKey !== "string")) throw new Error("模型配置格式无效");
    if (apiUrl) {
      let url; try { url = new URL(apiUrl); } catch { throw new Error("请输入完整模型接口地址"); }
      if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.hash || /[\s\\]/.test(apiUrl)) throw new Error("模型接口地址无效");
    }
    if (/[\u0000-\u001f\u007f]/.test(model) || apiKey && /[^\x21-\x7e]/.test(apiKey)) throw new Error("模型配置含无效字符");
    const context = await this.aiSettingsContext();
    if (expectedInstanceId !== context.instanceId) throw new Error("工作台身份已变化，请重新打开设置");
    const current = await readAiSettings(context.root, context.instanceId);
    const values = { ...current.values, CHAT_API_URL: apiUrl.trim() || current.values.CHAT_API_URL, CHAT_MODEL: model.trim(), CHAT_LIGHT_MODEL: lightModel === undefined ? current.values.CHAT_LIGHT_MODEL : lightModel.trim(), RAG_CONTEXT_WINDOW_TOKENS: contextWindowTokens === undefined ? current.values.RAG_CONTEXT_WINDOW_TOKENS : contextWindowTokens.trim(), RAG_DEEPSEEK_THINKING: thinking === undefined ? current.values.RAG_DEEPSEEK_THINKING : thinking, CHAT_API_KEY: apiKey || "" };
    return saveAiSettings({ ...context, expectedRevision, operationId, values, keyAction: clearKey ? "remove" : apiKey ? "replace" : "keep", contextWindowConfirmed: contextWindowTokens !== undefined });
  }
  async probe({ action, apiUrl = "", model = "", apiKey = "", expectedRevision, expectedInstanceId, signal }) {
    const context = await this.aiSettingsContext();
    if (expectedInstanceId !== context.instanceId) throw new Error("工作台身份已变化，请重新打开设置");
    const current = await readAiSettings(context.root, context.instanceId);
    if (expectedRevision !== current.revision) throw new Error("模型设置已在另一处更新，请核对最新设置");
    const endpoint = apiUrl.trim() || current.values.CHAT_API_URL;
    if (!apiKey && endpoint !== current.values.CHAT_API_URL) throw new Error("更换接口地址后请重新填写密钥");
    const transport = current.remoteManaged && endpoint === current.values.CHAT_API_URL ? (url, init) => remoteSafeFetch(url, init, this.aiOutboundPolicy) : fetch;
    const result = await probeAiDraft({ action, endpoint, model, key: apiKey || current.values.CHAT_API_KEY, signal, transport });
    const latest = await this.aiSettingsContext();
    if (latest.instanceId !== context.instanceId || latest.root !== context.root) throw new Error("工作台身份已变化，请重新打开设置");
    if ((await readAiSettings(context.root, context.instanceId)).revision !== current.revision) throw new Error("模型设置已在另一处更新，请重新检查");
    return result;
  }
  async deploymentPreview() {
    if (!this.deploymentAi || !this.deploymentPreviewId) throw new Error("工作台尚未启动");
    const context = await this.aiSettingsContext(), current = await readAiSettings(context.root, context.instanceId);
    return { ...aiSettingsSummary({ instanceId: context.instanceId, revision: current.revision, operationId: null, values: this.deploymentAi }), previewId: this.deploymentPreviewId };
  }
  async restoreDeployment({ expectedInstanceId, expectedRevision, operationId, previewId }) {
    if (!this.deploymentAi || previewId !== this.deploymentPreviewId) throw new Error("部署配置已变化，请重新核对");
    const context = await this.aiSettingsContext(); if (context.instanceId !== expectedInstanceId) throw new Error("工作台身份已变化，请重新打开设置");
    return saveAiSettings({ ...context, expectedRevision, operationId, values: { ...this.deploymentAi }, keyAction: this.deploymentAi.CHAT_API_KEY ? "replace" : "remove", remoteManaged: false });
  }
  async start(onProgress = () => {}) {
    if (this.state === "running") return this.status();
    if (this.state !== "stopped") throw new Error(this.issue || "工作台正在操作中");
    const env = await this.readEnvironment();
    this.deploymentAi = Object.fromEntries(aiSettingsFields.map(field => [field, env[field] || ""])); this.deploymentPreviewId = crypto.randomUUID();
    this.aiOutboundPolicy = { AI_SETTINGS_ALLOWED_ENDPOINTS: env.AI_SETTINGS_ALLOWED_ENDPOINTS };
    let settingsRoot = path.join(this.root, "config");
    try { settingsRoot = (await this.aiSettingsContext()).root; }
    catch { /* Basic records remain available; the AI reader fails closed. */ }
    const webPort = await availablePort(this.ports.web), mcpPort = await availablePort(this.ports.mcp);
    const data = path.join(this.root, "data");
    const release = await acquireInstanceLock(data, "desktop-services", await desktopOwnership(data));
    this.release = release; this.state = "starting"; this.issue = "";
    const common = { ...env, NODE_ENV: "production", LOG_ROOT: path.join(this.root, "data"), INDEX_ROOT: path.join(this.root, "index"),
      BACKUP_ROOT: path.join(this.root, "backups"), COOKIE_SECURE: "false", NEXT_TELEMETRY_DISABLED: "1" };
    delete common.AI_SETTINGS_ROOT;
    // Credentials are fresh for this run and travel only through inherited env/IPC.
    const token = crypto.randomBytes(32).toString("base64url");
    try {
      onProgress("records");
      await upgradeDefaultPrompts(path.join(this.root, "data"));
      const mcp = launch("mcp", this.mcpRoot, { ...common, MCP_HTTP_PORT: String(mcpPort), MCP_HTTP_TOKEN: token }, this.workerOptions);
      this.processes.push(mcp);
      await registerDesktopWorker(data, mcp.child.pid); mcp.child.send({ type: "start" }); await mcp.ready;
      onProgress("interface");
      const web = launch("web", this.webRoot, { ...common, ...(settingsRoot ? { AI_SETTINGS_ROOT: settingsRoot } : {}), PORT: String(webPort), HOSTNAME: "127.0.0.1", STUDY_LOG_MCP_URL: `http://127.0.0.1:${mcpPort}/mcp`, STUDY_LOG_MCP_TOKEN: token }, this.workerOptions);
      this.processes.push(web);
      await registerDesktopWorker(data, web.child.pid); web.child.send({ type: "start" }); await web.ready;
      this.state = "running"; this.url = `http://127.0.0.1:${webPort}/study-log`;
      for (const service of this.processes) service.ended.then(() => {
        if (this.state === "running") {
          this.state = "failed"; this.issue = errorText; this.url = null;
          for (const other of this.processes) if (other !== service) void other.stop().catch(() => {});
        }
      });
      return this.status();
    } catch (error) {
      await Promise.allSettled(this.processes.map(item => item.stop()));
      this.state = "failed"; this.issue = errorText; throw new Error(`${error.message}；${errorText}`);
    }
  }
  async stop() {
    if (this.state === "stopped") return this.status();
    const failed = this.state === "failed"; this.state = "stopping";
    try {
      // Web first: allow in-flight writes/RAG to finish with MCP still available.
      const failures = [];
      for (const item of [...this.processes].reverse()) {
        try { await item.stop(); } catch (error) { failures.push(error); }
      }
      if (failed || failures.length) throw new Error(errorText);
      await this.release(); this.release = null; this.processes = []; this.state = "stopped"; this.url = null;
      return this.status();
    } catch (error) { this.state = "failed"; this.issue = errorText; throw error; }
  }
  async backup(archive) {
    const destination = await this.rootPath(archive);
    await this.stop();
    return backupInstance(this.root, destination, { protectFile: privateFile });
  }
  async shutdown() {
    try { return await this.stop(); }
    catch {
      // A crashed worker still leaves its instance lock, but the launcher can
      // exit once every owned process has actually ended. No lock recovery here.
      await Promise.allSettled(this.processes.map(item => item.stop()));
      return this.status();
    }
  }
  async verify(archive) { const result = await verifyArchive(archive); return { verified: true, files: result.manifest.entries.length, archive: result.archive }; }
  async restore(archive, root) {
    await this.stop(); root = await this.rootPath(root);
    const result = await restoreInstance(archive, root, { onReserved: async directory => {
      await privateDirectory(directory);
      // The server instance id travels with the backup. Device drafts must not.
      await atomicPrivateFile(path.join(directory, ".desktop-draft-id"), crypto.randomUUID());
    } });
    await this.select({ root }); return { ...result, ...this.status() };
  }
}
