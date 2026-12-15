"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/AuthGate";
import { creditIssue, selectModel, type PlatformModel, type ModelAccess } from "@/lib/platform-credit";
import { requestJson } from "@/lib/client-http";
import { requestAiOperation } from "@/lib/client-ai-operation";

export function usePlatformModel(active: boolean) {
  const { hosted } = useSession();
  const [models, setModels] = useState<PlatformModel[]>([]);
  const [preferred, select] = useState("");
  const selected = selectModel(models, preferred);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const enabled = useRef(false); enabled.current = hosted && active;
  const refresh = useCallback(async () => {
    if (!enabled.current) return;
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    setLoading(true); setError("");
    try {
      const result = await requestJson<ModelAccess>("/api/rag/models", { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Array.isArray(result.models) || !result.models.every(model => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(model.id) && typeof model.name === "string" && model.name.trim() &&
        (model.blocked == null || model.blocked === "member" || model.blocked === "site")) ||
        !Number.isSafeInteger(result.remainingMicroCny) || result.remainingMicroCny < 0) throw new Error("Invalid model catalogue");
      setModels(result.models); setRemaining(result.remainingMicroCny); setError("");
      select(previous => previous || selectModel(result.models, ""));
    } catch { if (!controller.signal.aborted) { setModels([]); setRemaining(null); setError("读取可用模型失败，请重试"); } }
    finally { if (pending.current === controller) { pending.current = null; setLoading(false); } }
  }, []);
  useEffect(() => {
    enabled.current = hosted && active;
    void refresh(); window.addEventListener("focus", refresh);
    return () => { enabled.current = false; pending.current?.abort(); window.removeEventListener("focus", refresh); };
  }, [hosted, active, refresh]);
  const issue = !hosted ? "" : error || (loading ? "正在读取模型与额度" : !models.length ? "暂无可用模型，请联系管理员分配" : !selected ? "原模型不可用，请重新选择" : creditIssue(models.find(item => item.id === selected), remaining));
  async function request<T>(url: string, input: unknown, signal: AbortSignal): Promise<T> {
    if (issue) throw new Error(issue);
    try { return await requestAiOperation<T>(url, input, hosted ? selected : undefined, signal); }
    finally { void refresh(); }
  }
  // A background refresh must not unmount a composer with a previously verified model.
  const canCompose = !hosted || Boolean(selected && remaining !== null && !creditIssue(models.find(item => item.id === selected), remaining));
  return { hosted, models, selected, select, remaining, issue, error, loading, refresh, request, canCompose, ready: !hosted || !issue };
}
export type PlatformModelController = ReturnType<typeof usePlatformModel>;
