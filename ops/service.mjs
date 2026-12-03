import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { acquireInstanceLock, assertNoLinks, upgradeDefaultPrompts } from "./instance.mjs";

export async function validateServiceEnvironment(environment) {
  const data = environment.LOG_ROOT;
  if (!data || !path.isAbsolute(data)) throw new Error("LOG_ROOT 必须是已初始化学习记录的保存位置绝对路径");
  await assertNoLinks(data);
  const identityFile = path.join(data, ".instance.json");
  await assertNoLinks(identityFile);
  const identity = JSON.parse(await fs.readFile(identityFile, "utf8"));
  if (identity.schemaVersion !== 1 || typeof identity.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(identity.id)) throw new Error("工作台标识无效");
  const workspaces = Boolean(environment.WORKSPACE_IDENTITY_URL);
  if ((identity.workspaces === true) !== workspaces) throw new Error("请检查实例目录与身份服务配置");
  const credential = workspaces ? ["WORKBENCH_WORKER_KEY", 12] : ["APP_PASSWORD", 12];
  for (const [name, minimum] of [credential, ["SESSION_SECRET", 32]]) {
    if ((environment[name] || "").trim().length < minimum || /^(?:change-me|replace-|dev-session-secret)/i.test(environment[name])) throw new Error(`${name} 缺失或不安全`);
  }
  return data;
}

/** The official Web entrypoints hold the same exclusive lock as maintenance. */
export async function runService(command, args, { cwd, env = process.env, stdio = "inherit" } = {}) {
  const data = await validateServiceEnvironment(env);
  const release = await acquireInstanceLock(data, "web-service");
  try {
    if (!env.WORKSPACE_IDENTITY_URL) await upgradeDefaultPrompts(data);
    if (env.AI_SETTINGS_ROOT && !env.WORKSPACE_IDENTITY_URL) {
      try {
        const { initializeAiSettings } = await import("./ai-settings.mjs");
        const identity = JSON.parse(await fs.readFile(path.join(data, ".instance.json"), "utf8"));
        await initializeAiSettings({ root: env.AI_SETTINGS_ROOT, instanceId: identity.id, env });
      } catch { console.warn("模型设置暂时不可用，基本记录仍可使用。"); }
    }
  } catch (error) { await release(); throw error; }
  let child;
  try { child = spawn(command, args, { cwd, env, stdio, windowsHide: true }); }
  catch (error) { await release(); throw error; }
  const stop = signal => { if (child.exitCode === null && child.signalCode === null) child.kill(signal); };
  const onInterrupt = () => stop("SIGINT"), onTerminate = () => stop("SIGTERM");
  process.on("SIGINT", onInterrupt); process.on("SIGTERM", onTerminate);
  try {
    const result = await new Promise(resolve => {
      let startupError = null;
      child.once("error", error => { startupError = error; });
      // Wait for close, not just exit, so the service has finished its output.
      child.once("close", (code, signal) => resolve({ code, signal, startupError }));
    });
    if (result.startupError) { await release(); throw new Error("Web 服务进程未能启动，请检查运行环境"); }
    if (result.code !== 0 || result.signal) throw new Error("工作台服务异常停止，暂时无法重新打开。请按维护说明检查服务和学习记录，不要删除文件");
    await release();
  } finally { process.off("SIGINT", onInterrupt); process.off("SIGTERM", onTerminate); }
}
