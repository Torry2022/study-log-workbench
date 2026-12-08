import fs from "node:fs/promises";
import path from "node:path";
import { todayInShanghai } from "./study-date";

export async function ensureWorkspaceLogs(root: string) {
  try {
    if ((await fs.stat(root)).isDirectory()) return;
    throw new Error("Expected a workspace directory");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }

  const staged = await fs.mkdtemp(path.join(path.dirname(root), ".new-workspace-"));
  try {
    const date = todayInShanghai();
    const example = await fs.readFile(path.resolve("../ops/welcome-workspace-log.md"), "utf8");
    await fs.writeFile(path.join(staged, date.slice(0, 7) + "_学习日志.md"), "## " + date + "\n\n" + example, { mode: 0o600 });
    // Keep the directory nonempty after the sample is deleted, including during concurrent first reads.
    await fs.writeFile(path.join(staged, ".initialized"), "", { mode: 0o600 });
    try {
      await fs.rename(staged, root);
    } catch (error) {
      if (!["EEXIST", "ENOTEMPTY", "EPERM"].includes((error as NodeJS.ErrnoException).code || "") ||
          !(await fs.stat(root)).isDirectory()) throw error;
    }
  } finally {
    await fs.rm(staged, { recursive: true, force: true });
  }
}
