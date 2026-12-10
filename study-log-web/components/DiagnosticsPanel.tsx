"use client";
import { createPortal } from "react-dom";
import { ChevronRight, Download, FileClock, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useDialogExit, lockBodyScroll } from "@/hooks/use-dialog-exit";
import { AppFeedback, type FeedbackMessage } from "./AppFeedback";
import { InlineStatus } from "./InlineStatus";
import { clearDiagnostics, diagnosticExport, diagnosticStorageLimited, startDiagnostics } from "@/lib/diagnostics";

export function DiagnosticsLifecycle() { useEffect(startDiagnostics, []); return null; }
const ranges = [[1, "1 小时"], [24, "24 小时"], [72, "3 天"], [0, "7 天"]] as const;
export function DiagnosticsPanel() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="diagnostics-entry" aria-label="诊断日志" onClick={() => setOpen(true)}>
    <span className="diagnostics-entry-icon"><FileClock size={20} /></span>
    <span><strong>诊断日志</strong><small>导出运行记录，协助排查问题</small></span><ChevronRight size={18} aria-hidden="true" />
  </button>{open && <DiagnosticsDialog onClose={() => setOpen(false)} />}</>;
}
export function DiagnosticsContent() {
  const [hours, setHours] = useState(24);
  const [recordCount, setRecordCount] = useState(0), [busy, setBusy] = useState(true), [issue, setIssue] = useState("");
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(null), 3200);
    return () => clearTimeout(timer);
  }, [feedback]);
  useEffect(() => {
    let active = true;
    setBusy(true); setIssue("");
    diagnosticExport(hours).then(text => {
      if (!active) return;
      setRecordCount((JSON.parse(text) as { records: unknown[] }).records.length);
      if (diagnosticStorageLimited()) setIssue("存储空间受限，当前可导出已保留的记录");
    }).catch(() => { if (active) { setRecordCount(0); setIssue("记录读取失败，请重新打开窗口"); } }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [hours]);
  async function exportFile() {
    setBusy(true);
    try {
      const text = await diagnosticExport(hours), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = "study-log-diagnostics.json"; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ message: "诊断文件已导出", tone: "success" });
    } catch { setIssue("导出失败，请重试"); } finally { setBusy(false); }
  }
  async function clear() {
    setBusy(true);
    try { await clearDiagnostics(); setRecordCount(0); setIssue(""); setFeedback({ message: "诊断记录已清空", tone: "success" }); }
    catch { setIssue("清空失败，请重试"); } finally { setBusy(false); }
  }
  return <><div className="diagnostics-body">
        <fieldset className="diagnostics-range"><legend>导出范围</legend><div role="group" aria-label="诊断日志导出范围">
          {ranges.map(([value, label]) => <button key={value} type="button" aria-pressed={hours === value} disabled={busy} onClick={() => setHours(value)}>{label}</button>)}
        </div></fieldset>
        <p className="diagnostics-count" role="status">{busy ? "正在读取记录" : recordCount ? `所选范围内有 ${recordCount} 条记录` : "所选范围内暂无记录"}</p>
        <div className="diagnostics-privacy"><ShieldCheck size={16} /><p>文件包含操作时间、应用版本、请求状态和运行事件。日志正文、搜索词、账号和凭据不会写入。文件保存到本机。需要协助排查时，可将文件发给维护者。</p></div>
        <InlineStatus show={Boolean(issue)}><p className="status-line warning" role="status">{issue}</p></InlineStatus>
      </div>
      <footer className="diagnostics-footer">
        <button type="button" className="button secondary diagnostics-clear" disabled={busy || !recordCount} onClick={() => void clear()}><Trash2 size={15} />清空记录</button>
        <button type="button" className="button primary" disabled={busy || !recordCount} onClick={() => void exportFile()}><Download size={16} />导出日志</button>
      </footer><AppFeedback feedback={feedback} onDismiss={() => setFeedback(null)} />
  </>;
}

export function DiagnosticsDialog({ onClose }: { onClose: () => void }) {
  const { backdropRef, requestExit } = useDialogExit(close);
  function close() { requestExit(onClose); }
  useEffect(() => lockBodyScroll(), []);
  return createPortal(<div ref={backdropRef} className="help-dialog-backdrop diagnostics-backdrop" onClick={close}>
    <section className="help-dialog diagnostics-dialog" role="dialog" aria-modal="true" aria-labelledby="diagnostics-title" onClick={event => event.stopPropagation()}>
      <header className="help-dialog-header"><div><span className="help-dialog-icon"><FileClock size={20} /></span><h2 id="diagnostics-title">诊断日志</h2></div>
        <button type="button" aria-label="关闭诊断日志" onClick={close}><X size={18} /></button></header>
      <DiagnosticsContent />
    </section></div>, document.body);
}
