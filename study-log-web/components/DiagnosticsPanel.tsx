"use client";

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { DiagnosticsExport } from "@study-log/ui";
import { AUTH_EXPIRED_EVENT } from "@/lib/client-http";
import { clearDiagnostics, diagnosticExport, diagnosticStorageLimited, hasDiagnosticSession, startDiagnostics } from "@/lib/diagnostics";

export function DiagnosticsLifecycle() { useEffect(startDiagnostics, []); return null; }

export function DiagnosticsContent() {
  const access = useRef<AbortSignal | null>(null);
  useLayoutEffect(() => {
    const controller = new AbortController();
    access.current = controller.signal;
    return () => controller.abort();
  }, []);
  const verify = useCallback(async () => {
    const signal = access.current!;
    const active = await hasDiagnosticSession(signal);
    signal.throwIfAborted();
    if (!active) {
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
      throw Error("登录已过期");
    }
    return signal;
  }, []);
  const read = useCallback(async (hours: number) => diagnosticExport(hours, await verify()), [verify]);
  return <DiagnosticsExport read={read} clear={async () => clearDiagnostics(await verify())} storageLimited={diagnosticStorageLimited} />;
}
