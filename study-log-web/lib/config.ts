import path from "node:path";
import { AsyncLocalStorage } from "node:async_hooks";

export const LOG_FILE_PATTERN = /^(\d{4})(?:-(\d{2}))?_学习日志\.md$/;

const scopeKey = Symbol.for("study-log.workspace-context.v1");
const scopes = globalThis as typeof globalThis & { [scopeKey]?: AsyncLocalStorage<string> };
const workspace = scopes[scopeKey] ??= new AsyncLocalStorage<string>();

export function withWorkspace<T>(id: string, operation: () => T): T {
  if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) {
    throw new Error("Invalid workspace identifier");
  }
  return workspace.run(id, operation);
}

export function currentWorkspace(): string | undefined { return workspace.getStore(); }

function resolveRoot(root: string): string {
  const id = workspace.getStore();
  if (id) return path.join(root, id);
  if (process.env.WORKSPACE_IDENTITY_URL) throw new Error("Workspace identity required");
  return path.resolve(root);
}

export function getLogRoot(): string {
  const root = process.env.LOG_ROOT?.trim();
  if (!root || !path.isAbsolute(root)) throw new Error("LOG_ROOT must be an explicit absolute data directory");
  return resolveRoot(root);
}

export function getLogIndexRoot(): string | undefined {
  const root = process.env.INDEX_ROOT?.trim();
  return root && path.isAbsolute(root) ? resolveRoot(root) : undefined;
}

export function getBackupRoot(): string {
  const root = process.env.BACKUP_ROOT?.trim();
  if (!root || !path.isAbsolute(root)) throw new Error("BACKUP_ROOT must be an explicit absolute backup directory");
  return resolveRoot(root);
}

function requiredSecret(name: string, minimum: number): string {
  const value = process.env[name] || "";
  if (value.trim().length < minimum || /^(?:change-me|replace-|dev-session-secret)/i.test(value)) {
    throw new Error(`${name} is missing or insecure; initialize the instance before starting`);
  }
  return value;
}

export function getAppPassword(): string { return requiredSecret("APP_PASSWORD", 12); }
export function getSessionSecret(): string { return requiredSecret("SESSION_SECRET", 32); }

export function getCookieSecure(): boolean {
  const value = process.env.COOKIE_SECURE?.trim().toLowerCase();
  if (["true", "1", "yes"].includes(value || "")) return true;
  if (["false", "0", "no"].includes(value || "")) return false;
  return process.env.NODE_ENV === "production";
}
