import { currentWorkspace } from "./config.ts";
import { getMcpConfig, inspectMcpConfig } from "./mcp-config.ts";
import { createRagQueryStream } from "./rag-query.ts";
import type { RagTaskSubmission } from "./rag-task-types.ts";
import { RagTaskError } from "./rag-task-store.ts";

function usageEndpoint(task: string) {
  const workspace = currentWorkspace();
  if (!workspace || !process.env.WORKSPACE_IDENTITY_URL || !process.env.WORKBENCH_WORKER_KEY)
    throw new Error("Missing workspace execution configuration");
  return new URL("/api/platform/usage/" + workspace + "/" + task + "/", process.env.WORKSPACE_IDENTITY_URL);
}

export function workspaceTasksConfigured() {
  return Boolean(process.env.WORKBENCH_WORKER_KEY && process.env.WORKBENCH_WORKER_KEY.length >= 32 && inspectMcpConfig().configured);
}

async function updateUsage(task: string, action: string, body: object) {
  return fetch(new URL(action, usageEndpoint(task)), {
    method: "PUT", redirect: "error", cache: "no-store", signal: AbortSignal.timeout(8000),
    headers: { "Content-Type": "application/json", "X-Worker-Key": process.env.WORKBENCH_WORKER_KEY! },
    body: JSON.stringify(body)
  });
}

export async function runWorkspaceTask(input: RagTaskSubmission, signal: AbortSignal, task: string) {
  if (!input.modelId) throw new RagTaskError("RAG_MODEL_REQUIRED", "请选择问答模型", 400);
  signal.throwIfAborted();
  const chat = await reserveWorkspaceModel(task, input.modelId);
  signal.throwIfAborted();
  return createRagQueryStream(input, { chat, lightChat: chat, mcp: getMcpConfig(), executionEnv: {} }, signal);
}

export async function reserveWorkspaceModel(task: string, model: string) {
  const response = await updateUsage(task, "reservation", { model });
  if (!response.ok) {
    if (response.status === 429) throw new RagTaskError("RAG_BUDGET_EXHAUSTED", "本月剩余额度不足", 429);
    if (response.status === 403) throw new RagTaskError("RAG_MODEL_UNAVAILABLE", "所选模型已停用或授权已变更", 403);
    throw new Error("Task reservation failed");
  }
  const reserved = await response.json() as { model?: unknown; name?: unknown };
  if (reserved.model !== model || typeof reserved.name !== "string" || !reserved.name.trim() || reserved.name.length > 200) throw new Error("Invalid reserved model");
  return { apiKey: process.env.WORKBENCH_WORKER_KEY!, model: reserved.name, baseUrl: new URL("chat/completions", usageEndpoint(task)).href };
}

export async function finishWorkspaceTask(task: string, state: string, errorCode: string) {
  const result = await updateUsage(task, "completion", { state: state === "interrupted" ? "failed" : state, errorCode });
  if (!result.ok && result.status !== 404) throw new Error("Task settlement unavailable");
}
