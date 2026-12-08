import { workspaceTasksConfigured } from "@/lib/workspace-task-execution";
import packageInfo from "../../../package.json";
import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { currentWorkspace, getLogRoot } from "@/lib/config";
import { ChatConfigurationError, inspectChatConfig, inspectRagChatConfig, snapshotAiEnvironment } from "@/lib/ai-config";
import { inspectWritingPrompts } from "@/lib/ai-prompts";
import { inspectMcpConfig } from "@/lib/mcp-config";
import { currentRagTaskRuntime } from "@/lib/rag-task-runtime";
import { remoteEndpointAllowed } from "@/lib/ai-outbound";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = workspaceRoute(async (request: NextRequest) => {
  const workspace = currentWorkspace();
  if (workspace) {
    const ready = workspaceTasksConfigured();
    const provider = Boolean(process.env.WORKBENCH_WORKER_KEY && process.env.WORKBENCH_WORKER_KEY.length >= 32);
    const templates = await inspectWritingPrompts();
    return NextResponse.json({ instanceId: workspace, serverVersion: packageInfo.version, apiContractVersion: 1,
      authentication: { accounts: true },
      aiOperations: { protocolVersion: 1 },
      aiConfiguration: { provider: { configured: provider, issues: [] }, templates },
      features: { aiWriting: { supported: true, configured: provider && templates.generation.configured }, aiTaxonomy: { supported: true, configured: provider },
        aiHighlighting: { supported: true, configured: provider && templates.highlighting.configured }, aiNoteExtraction: { supported: true, configured: provider && templates.extraction.configured },
        ragTasks: { supported: true, configured: ready, protocolVersion: 1, questionEditing: true },
        rag: { supported: true, configured: ready } } }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const instance = JSON.parse(await fs.readFile(path.join(getLogRoot(), ".instance.json"), "utf8"));
    if (instance.schemaVersion !== 1 || typeof instance.id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(instance.id)) throw new Error("Invalid identity");
    let provider: ReturnType<typeof inspectChatConfig>, ragProvider: ReturnType<typeof inspectRagChatConfig>;
    try {
      const env = snapshotAiEnvironment();
      provider = inspectChatConfig(env); ragProvider = inspectRagChatConfig(env);
    } catch (error) {
      if (!(error instanceof ChatConfigurationError)) throw error;
      provider = { configured: false, issues: error.issues }; ragProvider = provider;
    }
    const templates = await inspectWritingPrompts();
    const settingsReadable = provider.issues.every(issue => issue.field !== "AI_SETTINGS");
    let targetsConfigured = false;
    try { const targets = JSON.parse(process.env.AI_SETTINGS_ALLOWED_ENDPOINTS || "[]"); targetsConfigured = Array.isArray(targets) && targets.some(value => typeof value === "string" && remoteEndpointAllowed(value)); } catch { /* Invalid policy keeps settings read-only. */ }
    const settingsWritable = settingsReadable && Boolean(process.env.AI_SETTINGS_ROOT) && process.env.AI_SETTINGS_REMOTE_WRITE_ENABLED === "true" && targetsConfigured;
    return NextResponse.json({
      instanceId: instance.id,
      apiContractVersion: 1,
      serverVersion: packageInfo.version,
      settings: { ai: { protocolVersion: 1, readable: settingsReadable, writable: settingsWritable,
        reason: !settingsReadable ? "config_unavailable" : settingsWritable ? "enabled" : "deployment_managed", reauthRequired: true } },
      aiConfiguration: { provider, templates },
      features: {
        ragTasks: { supported: true, configured: Boolean(currentRagTaskRuntime()), protocolVersion: 1, questionEditing: true },
        aiWriting: { supported: true, configured: provider.configured && templates.generation.configured },
        aiHighlighting: { supported: true, configured: provider.configured && templates.highlighting.configured },
        aiNoteExtraction: { supported: true, configured: provider.configured && templates.extraction.configured },
        aiTaxonomy: { supported: true, configured: provider.configured },
        rag: { supported: true, configured: ragProvider.configured && inspectMcpConfig().configured, issues: ragProvider.issues }
      }
    }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "工作台尚未完成初始化" }, { status: 503 });
  }
});
