export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build") {
    const { installServerDiagnostics } = await import("./lib/server-diagnostics");
    installServerDiagnostics();
  }
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.NEXT_PHASE !== "phase-production-build" && process.env.LOG_ROOT) {
    const { prebuildLogIndexes } = await import("./lib/log-prebuild");
    if (process.env.WORKSPACE_IDENTITY_URL) {
      const { recoverWorkspaceTasks } = await import("./lib/workspace-task-recovery");
      const { withWorkspace } = await import("./lib/config");
      const { logIndexTarget } = await import("./lib/log-full-text");
      const ids = await recoverWorkspaceTasks();
      void prebuildLogIndexes(ids.map(id => withWorkspace(id, logIndexTarget)));
      return;
    }
    const { startRagTaskRuntime } = await import("./lib/rag-task-runtime");
    startRagTaskRuntime();
    void prebuildLogIndexes();
  }
}
