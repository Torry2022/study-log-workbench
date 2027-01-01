"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { type ConfirmationOptions } from "@study-log/ui";

type PendingConfirmation = ConfirmationOptions & { open: true; onDiscard?: () => void };

export function useConfirmation() {
  const [confirmation, setConfirmation] = useState<PendingConfirmation | null>(null);
  const resolverRef = useRef<((confirmed: boolean) => void) | null>(null);
  useEffect(() => () => { resolverRef.current?.(false); resolverRef.current = null; }, []);

  const confirm = useCallback((options: ConfirmationOptions) => {
    resolverRef.current?.(false);
    setConfirmation({ ...options, open: true });
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
    });
  }, []);

  const resolveConfirmation = useCallback((confirmed: boolean) => {
    resolverRef.current?.(confirmed);
    resolverRef.current = null;
    setConfirmation(null);
  }, []);

  const confirmLogLeave = useCallback(async (date: string, warning?: string) => {
    let discard = false;
    resolverRef.current?.(false);
    setConfirmation({
      open: true, title: "离开当前日志？",
      message: `${date} 的日志还没有保存。保留后，再次编辑这一天时会恢复本机草稿。${warning ?? ""}`,
      cancelLabel: "继续编辑", confirmLabel: "保留草稿并离开",
      onDiscard: () => { discard = true; resolveConfirmation(false); }
    });
    const keep = await new Promise<boolean>(resolve => { resolverRef.current = resolve; });
    return keep ? "keep" : discard ? "discard" : "cancel";
  }, [resolveConfirmation]);

  return { confirmation, confirm, resolveConfirmation, confirmLogLeave };
}
