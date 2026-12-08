import { currentWorkspace } from "./config.ts";
import { AiOperationError } from "./ai-operation-store.ts";
import { workspaceAiRuntime } from "./ai-operation-runtime.ts";
import type { AiOperationKind } from "./ai-operation-types.ts";

export function hostedAiOperation(request: Request, kind: AiOperationKind, input: unknown): Response | null {
  if (!currentWorkspace()) return null;
  try {
    const operation = workspaceAiRuntime().create(request.headers.get("X-Study-Log-Operation-Id") || "", kind,
      request.headers.get("X-Study-Log-Model") || "", input);
    return Response.json({ operation }, { status: 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) { return aiOperationError(error); }
}
export function aiOperationError(error: unknown): Response {
  if (error instanceof AiOperationError) return Response.json({ error: error.message, code: error.code }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  return Response.json({ error: "操作记录暂时无法读取，请稍后重试", code: "AI_OPERATION_STORAGE" }, { status: 503, headers: { "Cache-Control": "no-store" } });
}
