export async function register() {
  // Hosted runtimes belong to individual workspaces and start in their own context.
  if (process.env.WORKSPACE_IDENTITY_URL) return;
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.LOG_ROOT) {
    const { startRagTaskRuntime } = await import("./lib/rag-task-runtime");
    startRagTaskRuntime();
  }
}
