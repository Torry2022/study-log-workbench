"use client";

import { createPortal } from "react-dom";
import { FileClock } from "lucide-react";
import { useEffect } from "react";
import { Dialog, DiagnosticsExport } from "@study-log/ui";
import { clearDiagnostics, diagnosticExport, diagnosticStorageLimited, startDiagnostics } from "@/lib/diagnostics";

export function DiagnosticsLifecycle() { useEffect(startDiagnostics, []); return null; }

export function DiagnosticsContent() {
  return <DiagnosticsExport read={diagnosticExport} clear={clearDiagnostics} storageLimited={diagnosticStorageLimited} />;
}

export function DiagnosticsDialog({ onClose }: { onClose: () => void }) {
  return createPortal(<Dialog title="诊断日志" kind="detail" className="diagnostics-dialog" icon={FileClock} onClose={onClose}>
    <DiagnosticsContent />
  </Dialog>, document.body);
}
