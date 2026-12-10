"use client";
import { createPortal } from "react-dom";
import { ChevronRight, Download, FileClock, RefreshCw, ShieldCheck, Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";
import { useDialogExit, lockBodyScroll } from "@/hooks/use-dialog-exit";
import { AppFeedback, type FeedbackMessage } from "./AppFeedback";
import { InlineStatus } from "./InlineStatus";
import { clearDiagnostics, diagnosticExport, diagnosticStorageLimited, startDiagnostics } from "@/lib/diagnostics";
import type { DiagnosticEvent } from "../public/ui/diagnostics.mjs";

export function DiagnosticsLifecycle() { useEffect(startDiagnostics, []); return null; }
const ranges = [[1, "1 小时"], [24, "24 小时"], [72, "3 天"], [0, "全部"]] as const;
const events: Record<string, string> = {
  "app.start": "启动应用", "app.background": "进入后台", "app.foreground": "返回应用", "app.stop": "关闭应用",
  "request.start": "发起请求", "request.end": "请求完成", "request.error": "请求中断",
  "auth.restore": "恢复登录状态", "auth.accepted": "登录验证通过", "auth.rejected": "登录验证失效", "auth.logout": "退出登录",
  "credential.found": "读取登录凭据", "credential.missing": "等待登录", "credential.error": "凭据读取失败",
  "search.start": "开始搜索", "search.results": "搜索完成", "navigation.start": "打开搜索结果",
  "navigation.found": "定位完成", "navigation.missing": "定位未完成", "storage.reset": "重新建立诊断记录",
  "storage.error": "记录保存失败", "export.created": "导出诊断文件", "runtime.error": "运行异常"
};
const operations: Record<string, string> = {
  auth: "登录服务", search: "日志搜索", logs: "学习日志", notes: "随记", favorites: "收藏", stats: "统计",
  taxonomy: "分类管理", rag: "问答", capabilities: "工作台连接", materials: "材料提取", assets: "附件",
  backups: "历史版本", models: "模型服务", settings: "应用设置", diagnostics: "诊断记录",
  users: "用户管理", invitations: "邀请", admin: "服务管理", accounts: "账号服务", usage: "模型额度"
};
export function DiagnosticsPanel() {
  const [open, setOpen] = useState(false);
  return <><button type="button" className="diagnostics-entry" aria-label="诊断日志" onClick={() => setOpen(true)}>
    <span className="diagnostics-entry-icon"><FileClock size={20} /></span>
    <span><strong>诊断日志</strong><small>导出运行记录，协助排查问题</small></span><ChevronRight size={18} aria-hidden="true" />
  </button>{open && <DiagnosticsDialog onClose={() => setOpen(false)} />}</>;
}
export function DiagnosticsDialog({ onClose }: { onClose: () => void }) {
  const { backdropRef, requestExit } = useDialogExit(close);
  const [hours, setHours] = useState(24), [revision, setRevision] = useState(0);
  const [records, setRecords] = useState<DiagnosticEvent[]>([]), [busy, setBusy] = useState(true), [issue, setIssue] = useState("");
  const [feedback, setFeedback] = useState<FeedbackMessage | null>(null);
  function close() { requestExit(onClose); }
  useEffect(() => lockBodyScroll(), []);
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
      setRecords((JSON.parse(text) as { records: DiagnosticEvent[] }).records);
      if (diagnosticStorageLimited()) setIssue("存储空间受限，当前可导出已保留的记录");
    }).catch(() => { if (active) setIssue("记录读取失败，请重试"); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [hours, revision]);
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
    try { await clearDiagnostics(); setRecords([]); setIssue(""); setFeedback({ message: "诊断记录已清空", tone: "success" }); }
    catch { setIssue("清空失败，请重试"); } finally { setBusy(false); }
  }
  return createPortal(<div ref={backdropRef} className="help-dialog-backdrop diagnostics-backdrop" onClick={close}>
    <section className="help-dialog diagnostics-dialog" role="dialog" aria-modal="true" aria-labelledby="diagnostics-title" onClick={event => event.stopPropagation()}>
      <header className="help-dialog-header"><div><span className="help-dialog-icon"><FileClock size={20} /></span><h2 id="diagnostics-title">诊断日志</h2></div>
        <button type="button" aria-label="关闭诊断日志" onClick={close}><X size={18} /></button></header>
      <div className="diagnostics-body">
        <p className="diagnostics-intro">遇到问题时，导出这台设备的运行记录供维护者排查</p>
        <fieldset className="diagnostics-range"><legend>时间范围</legend><div role="group" aria-label="诊断日志导出范围">
          {ranges.map(([value, label]) => <button key={value} type="button" aria-pressed={hours === value} disabled={busy} onClick={() => setHours(value)}>{label}</button>)}
        </div></fieldset>
        <div className="diagnostics-preview-heading"><h3>记录预览</h3><span>{records.length} 条记录</span>
          <button type="button" className="diagnostics-refresh" aria-label="刷新记录" title="刷新记录" disabled={busy} onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} /></button></div>
        <div className="diagnostics-records" aria-label="诊断记录预览" aria-busy={busy}>
          {busy && !records.length ? <div className="diagnostics-empty">正在读取运行记录</div> : records.length ? <ol>
            {records.slice(-4).reverse().map((row, index) => {
              const date = new Date(row.time || 0);
              return <li key={String(row.time) + index}><time dateTime={date.toISOString()}><strong>{date.toLocaleTimeString("zh-CN", { hour12: false })}</strong><span>{date.getMonth() + 1} 月 {date.getDate()} 日</span></time>
                <div><strong>{events[row.event] || "运行事件"}</strong><small>{operations[row.operation || ""] || "应用运行"}</small></div>
                {Boolean(row.status) && <span className={Number(row.status) >= 400 ? "diagnostics-code warning" : "diagnostics-code"}>{row.status}</span>}</li>;
            })}
          </ol> : <div className="diagnostics-empty"><FileClock size={24} /><strong>当前时段暂无记录</strong><span>后续运行事件会显示在这里</span></div>}
        </div>
        <p className="diagnostics-caption">预览最近 4 条，导出文件包含所选时段的全部记录</p>
        <div className="diagnostics-privacy"><ShieldCheck size={16} /><p>记录保留 7 天，包含时间、版本、请求状态和操作事件</p></div>
        <InlineStatus show={Boolean(issue)}><p className="status-line warning" role="status">{issue}</p></InlineStatus>
      </div>
      <footer className="diagnostics-footer">
        <button type="button" className="button secondary diagnostics-clear" disabled={busy || !records.length} onClick={() => void clear()}><Trash2 size={15} />清空记录</button>
        <button type="button" className="button primary" disabled={busy || !records.length} onClick={() => void exportFile()}><Download size={16} />导出日志</button>
      </footer><AppFeedback feedback={feedback} onDismiss={() => setFeedback(null)} />
    </section></div>, document.body);
}
