import fs from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { withWorkspace } from "./config.ts";
import { startRagTaskRuntime } from "./rag-task-runtime.ts";
import { runWorkspaceTask } from "./workspace-task-execution.ts";
import { workspaceAiRuntime } from "./ai-operation-runtime.ts";

async function needsRecovery(root: string) {
  let file = root;
  for (const segment of ["state", "rag-tasks.sqlite"]) {
    file = path.join(file, segment);
    const stat = await fs.lstat(file).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (!stat) return false;
    if (stat.isSymbolicLink() || (segment === "state" ? !stat.isDirectory() : !stat.isFile() || stat.nlink !== 1))
      throw new Error("Invalid task storage");
  }
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (db.prepare("select 1 from tasks where state in ('queued','running') or (state='succeeded' and save_state='pending') limit 1").get()) return true;
    return Boolean(db.prepare("select 1 from sqlite_master where type='table' and name='settlements'").get() &&
      db.prepare("select 1 from settlements limit 1").get());
  } finally { db.close(); }
}

export async function recoverWorkspaceTasks() {
  const root = process.env.LOG_ROOT;
  if (!root || !path.isAbsolute(root)) throw new Error("Configure LOG_ROOT");
  const entries = await fs.readdir(root, { withFileTypes: true }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  const ids: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(entry.name)) continue;
    ids.push(entry.name);
    try {
      if (await needsRecovery(path.join(root, entry.name))) withWorkspace(entry.name, () => startRagTaskRuntime(runWorkspaceTask));
    } catch { console.error("Workspace question storage could not be reopened"); }
    try {
      const file = path.join(root, entry.name, "state", "ai-operations.sqlite");
      const state = await fs.lstat(path.dirname(file)).catch(() => null);
      const stat = state?.isDirectory() && !state.isSymbolicLink() ? await fs.lstat(file).catch(() => null) : null;
      if (stat?.isFile() && !stat.isSymbolicLink() && stat.nlink === 1) withWorkspace(entry.name, () => workspaceAiRuntime());
    } catch { console.error("Workspace AI operation storage could not be reopened"); }
  }
  return ids;
}
