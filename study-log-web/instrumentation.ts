export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { installServerDiagnostics } = await import("./lib/server-diagnostics");
    installServerDiagnostics();
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.LOG_ROOT) {
    if (process.env.WORKSPACE_IDENTITY_URL) {
      const { recoverWorkspaceTasks } = await import("./lib/workspace-task-recovery");
      await recoverWorkspaceTasks();
      return;
    }
    const { startRagTaskRuntime } = await import("./lib/rag-task-runtime");
    startRagTaskRuntime();
  }
}
