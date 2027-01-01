import fs from "node:fs/promises";
import path from "node:path";
import { currentWorkspace, getLogRoot } from "./config.ts";

export async function currentInstanceId(): Promise<string | undefined> {
  return currentWorkspace() ?? readInstanceId(getLogRoot());
}

export async function readInstanceId(root: string): Promise<string | undefined> {
  // Legacy data directories can be read without an identity. A supplied id
  // must never match one of these directories.
  const raw = await fs.readFile(path.join(root, ".instance.json"), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  if (raw === undefined) return;
  const instance = JSON.parse(raw);
  if (instance.schemaVersion !== 1 || typeof instance.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(instance.id)) {
    throw new Error("Invalid identity");
  }
  return instance.id;
}
