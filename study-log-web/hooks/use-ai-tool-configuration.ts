"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { requestJson } from "@/lib/client-http";
import type { AiToolCapabilities } from "@/lib/writing-view";
import { useAiSettingsRefresh } from "./use-ai-settings-refresh";

export type AiToolConfiguration = ReturnType<typeof useAiToolConfiguration>;

export function useAiToolConfiguration(active: boolean) {
  const [capabilities, setCapabilities] = useState<AiToolCapabilities | null>(null);
  const [configurationError, setConfigurationError] = useState("");
  const request = useRef<AbortController | null>(null);
  const refreshConfiguration = useCallback(async () => {
    if (!active) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setCapabilities(null);
    setConfigurationError("");
    try {
      const next = await requestJson<AiToolCapabilities>("/api/capabilities", { signal: controller.signal });
      if (!next?.features) throw new Error("服务没有返回模型配置状态，请重试");
      if (!controller.signal.aborted) setCapabilities(next);
    } catch (error) {
      if (!controller.signal.aborted) setConfigurationError(error instanceof Error ? error.message : "读取 AI 配置失败");
    }
  }, [active]);

  useAiSettingsRefresh(active, refreshConfiguration);
  useEffect(() => {
    if (active) void refreshConfiguration();
    else { setCapabilities(null); setConfigurationError(""); }
    return () => request.current?.abort();
  }, [active, refreshConfiguration]);

  // A confirmation can outlive the check that enabled its action.
  const check = request.current;
  const isCurrent = () => Boolean(active && capabilities && check && !check.signal.aborted);
  return { capabilities: active ? capabilities : null, configurationError,
    configurationLoading: active && !capabilities && !configurationError, refreshConfiguration, isCurrent };
}
