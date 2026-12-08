"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/components/AuthGate";
import { requestJson } from "@/lib/client-http";
import { requestAiOperation } from "@/lib/client-ai-operation";

export function usePlatformModel(active: boolean) {
  const { hosted } = useSession();
  const [models, setModels] = useState<Array<{ id: string; name: string }>>([]);
  const [selected, select] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const enabled = useRef(false); enabled.current = hosted && active;
  const refresh = useCallback(async () => {
    if (!hosted || !active || !enabled.current) return;
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    setLoading(true);
    try {
      const result = await requestJson<{ models: Array<{ id: string; name: string }>; remainingMicroCny: number }>("/api/rag/models", { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (!Array.isArray(result.models) || !result.models.every(model => /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(model.id) && typeof model.name === "string") ||
        !Number.isSafeInteger(result.remainingMicroCny) || result.remainingMicroCny < 0) throw new Error("Invalid model catalogue");
      setModels(result.models); setRemaining(result.remainingMicroCny); setError("");
      select(previous => result.models.some(model => model.id === previous) ? previous : result.models[0]?.id || "");
    } catch { if (!controller.signal.aborted) { setModels([]); select(""); setRemaining(null); setError("读取可用模型失败，请重试"); } }
    finally { if (pending.current === controller) { pending.current = null; setLoading(false); } }
  }, [hosted, active]);
  useEffect(() => {
    enabled.current = hosted && active;
    void refresh(); window.addEventListener("focus", refresh);
    return () => { enabled.current = false; pending.current?.abort(); window.removeEventListener("focus", refresh); };
  }, [refresh]);
  const issue = !hosted ? "" : error || (loading ? "正在读取模型与额度" : !models.length ? "暂无可用模型，请联系维护者分配" : !selected ? "请选择模型" : remaining === 0 ? "本月额度已用完" : "");
  async function request<T>(url: string, input: unknown, signal: AbortSignal): Promise<T> {
    if (issue) throw new Error(issue);
    try { return await requestAiOperation<T>(url, input, hosted ? selected : undefined, signal); }
    finally { void refresh(); }
  }
  return { hosted, models, selected, select, remaining, issue, loading, refresh, request, ready: !hosted || !issue };
}
export type PlatformModelController = ReturnType<typeof usePlatformModel>;
