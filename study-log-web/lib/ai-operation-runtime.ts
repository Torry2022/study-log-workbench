import { createHash, randomUUID } from "node:crypto";
import { currentWorkspace, getLogRoot } from "./config.ts";
import { AiChatError } from "./ai-chat.ts";
import { ChatConfigurationError } from "./ai-config.ts";
import type { ChatConfig } from "./ai-config.ts";
import { WritingPromptError } from "./ai-prompts.ts";
import { GenerationPresetError } from "./generation-presets-store.ts";
import { AiGenerationInputError, generateLogDraft } from "./ai-generation.ts";
import { HighlightInputError, highlightLogFocus } from "./ai-highlighting.ts";
import { extractStudyNoteCandidates, NoteCandidateInputError, validateCandidateDocuments } from "./note-candidates.ts";
import { suggestTaxonomy, TaxonomySuggestionInputError } from "./ai-taxonomy.ts";
import { listStudyNotes } from "./notes-store.ts";
import { reserveWorkspaceModel, finishWorkspaceTask } from "./workspace-task-execution.ts";
import { AiOperationError, AiOperationStore, aiOperationView } from "./ai-operation-store.ts";
import type { AiOperationRecord } from "./ai-operation-store.ts";
import type { AiOperationFailure, AiOperationKind } from "./ai-operation-types.ts";

interface Execution {
  reserve: (id: string, model: string) => Promise<ChatConfig>;
  run: (record: AiOperationRecord, config: ChatConfig, signal: AbortSignal) => Promise<unknown>;
  settle: (id: string, state: string, code: string) => Promise<void>;
}
export function aiOperationUsageId(id: string) {
  const hex = createHash("sha256").update("study-log.ai-operation:" + id).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}
async function execute(record: AiOperationRecord, config: ChatConfig, signal: AbortSignal): Promise<unknown> {
  switch (record.kind) {
    case "generate": return { result: await generateLogDraft(record.input as Parameters<typeof generateLogDraft>[0], signal, config) };
    case "highlights": return { result: await highlightLogFocus(record.input as Parameters<typeof highlightLogFocus>[0], signal, config) };
    case "notes": return { result: await extractStudyNoteCandidates(validateCandidateDocuments((record.input as { documents?: unknown })?.documents), (await listStudyNotes()).tags, signal, config) };
    case "taxonomy": return suggestTaxonomy(record.input, signal, config);
  }
}
function failure(error: unknown): AiOperationFailure {
  if (error instanceof AiChatError || error instanceof GenerationPresetError || error instanceof ChatConfigurationError || error instanceof WritingPromptError)
    return { code: error.code, message: error.message, status: "status" in error ? error.status : 503 };
  if (error instanceof AiGenerationInputError || error instanceof HighlightInputError || error instanceof NoteCandidateInputError || error instanceof TaxonomySuggestionInputError)
    return { code: "AI_INVALID_INPUT", message: error.message, status: 400 };
  // Reservation errors are shared with the question executor; provider details stay in the service.
  if (error instanceof Error && "code" in error && (error.code === "RAG_BUDGET_EXHAUSTED" || error.code === "RAG_MODEL_UNAVAILABLE"))
    return { code: error.code === "RAG_BUDGET_EXHAUSTED" ? "AI_BUDGET_EXHAUSTED" : "AI_MODEL_UNAVAILABLE", message: error.message, status: error.code === "RAG_BUDGET_EXHAUSTED" ? 429 : 403 };
  return { code: "AI_OPERATION_FAILED", message: "处理失败，请稍后重试", status: 500 };
}
function ownerAlive(owner: string | null) {
  const pid = Number(owner?.split(":")[0]);
  if (!Number.isSafeInteger(pid) || pid < 1) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === "EPERM"; }
}

export class AiOperationRuntime {
  readonly store: AiOperationStore;
  readonly owner = `${process.pid}:${randomUUID()}`;
  private interval: ReturnType<typeof setInterval> | null = null;
  private active: { id: string; controller: AbortController } | null = null;
  private ticking = false;
  private stopped = false;
  private nextSettlement = 0;
  private execution: Execution;
  constructor(root: string, execution: Execution = { reserve: reserveWorkspaceModel, run: execute, settle: finishWorkspaceTask }) { this.store = new AiOperationStore(root); this.execution = execution; }
  start() {
    if (this.interval || this.stopped) return;
    this.interval = setInterval(() => { void this.tick(); }, 250); this.interval.unref(); void this.tick();
  }
  create(id: string, kind: AiOperationKind, model: string, input: unknown) {
    const record = this.store.create(id, kind, model, input); this.start(); void this.tick(); return aiOperationView(record);
  }
  get(id: string) { return aiOperationView(this.store.get(id)); }
  cancel(id: string) { this.store.cancel(id); if (this.active?.id === id) this.active.controller.abort(); void this.tick(); return this.get(id); }
  async tick() {
    if (this.stopped || this.ticking) return;
    this.ticking = true;
    try {
      const pending = this.store.pending();
      for (const record of pending) {
        if (record.state !== "running") continue;
        if (this.active?.id === record.id) { if (record.cancelRequested) this.active.controller.abort(); continue; }
        if (record.owner !== this.owner && ownerAlive(record.owner)) continue;
        this.store.finish(record.id, record.cancelRequested ? "cancelled" : "failed", null,
          { code: record.cancelRequested ? "AI_CANCELLED" : "AI_OPERATION_INTERRUPTED", message: record.cancelRequested ? "已取消操作" : "服务已重启，请重新发起操作", status: 409 });
      }
      if (Date.now() >= this.nextSettlement) {
        this.nextSettlement = Date.now() + 3000;
        for (const record of this.store.pending().filter(value => value.settlementPending)) {
          try { await this.execution.settle(aiOperationUsageId(record.id), record.state === "completed" ? "succeeded" : record.state, record.error?.code || ""); this.store.settled(record.id); }
          catch { /* Keep the receipt and retry settlement independently of result retrieval. */ }
        }
      }
      if (this.active) return;
      for (const record of this.store.pending()) {
        if (record.state !== "queued") continue;
        if (record.cancelRequested) { this.store.finish(record.id, "cancelled", null, { code: "AI_CANCELLED", message: "已取消操作", status: 499 }); continue; }
        if (!this.store.claim(record.id, this.owner)) continue;
        const controller = new AbortController(); this.active = { id: record.id, controller };
        void this.run(this.store.get(record.id), controller); break;
      }
    } catch { this.active?.controller.abort(); }
    finally { this.ticking = false; }
  }
  private async run(record: AiOperationRecord, controller: AbortController) {
    try {
      const config = await this.execution.reserve(aiOperationUsageId(record.id), record.modelId);
      controller.signal.throwIfAborted();
      const result = await this.execution.run(record, config, controller.signal);
      if (this.store.get(record.id).cancelRequested) controller.abort();
      controller.signal.throwIfAborted();
      this.store.finish(record.id, "completed", result, null);
    } catch (error) {
      try { this.store.finish(record.id, controller.signal.aborted ? "cancelled" : "failed", null,
        controller.signal.aborted ? { code: "AI_CANCELLED", message: "已取消操作", status: 499 } : failure(error)); }
      catch { /* A subsequent tick reconciles the ended executor before claiming more work. */ }
    } finally { this.active = null; this.nextSettlement = 0; void this.tick(); }
  }
  async stop() {
    this.stopped = true; if (this.interval) clearInterval(this.interval); this.interval = null;
    this.active?.controller.abort();
    while (this.active || this.ticking) await new Promise(resolve => setTimeout(resolve, 10));
    this.store.close();
  }
}

const registrySymbol = Symbol.for("study-log.ai-operations");
const globalRegistry = globalThis as typeof globalThis & { [registrySymbol]?: Map<string, AiOperationRuntime> };
export function workspaceAiRuntime() {
  if (!currentWorkspace()) throw new AiOperationError("AI_OPERATION_UNAVAILABLE", "请登录工作台账号", 403);
  const root = getLogRoot(), registry = globalRegistry[registrySymbol] ??= new Map();
  let runtime = registry.get(root);
  if (!runtime) { runtime = new AiOperationRuntime(root); registry.set(root, runtime); runtime.start(); }
  return runtime;
}
