export type AiOperationKind = "generate" | "highlights" | "notes" | "taxonomy";
export type AiOperationState = "queued" | "running" | "completed" | "failed" | "cancelled";
export interface AiOperationFailure { code: string; message: string; status: number }
export interface AiOperation {
  id: string; kind: AiOperationKind; modelId: string; state: AiOperationState;
  createdAt: string; updatedAt: string; result: unknown; error: AiOperationFailure | null;
}
export interface AiOperationResponse { operation: AiOperation }
