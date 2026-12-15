"use client";

import { Download, ShieldCheck, Trash2 } from "lucide-react";
import { useEffect, useId, useState, type ReactNode } from "react";
import { AppFeedback, useFeedback } from "./AppFeedback";
import { Segmented } from "./Controls";
import { InlineStatus } from "./InlineStatus";

type Props = {
  read: (hours: number) => Promise<string>;
  clear: () => Promise<void>;
  storageLimited?: () => boolean;
  source?: ReactNode;
  retentionDays?: number;
  privacy?: string;
  clearWarning?: string;
  fileName?: string;
};

/** The host supplies an already sanitized export. Never render record details. */
export function DiagnosticsExport({ read, clear: clearRecords, storageLimited, source, retentionDays = 7,
  privacy = "文件包含操作时间、应用版本、请求状态和运行事件。日志正文、搜索词、账号和凭据不会写入。文件保存到本机。",
  clearWarning = "将清空本机保留的全部诊断记录，包括所选范围以外的记录。学习日志不受影响。",
  fileName = "study-log-diagnostics.json" }: Props) {
  const warningId = useId();
  const ranges = [[1, "1 小时"], [24, "24 小时"], [72, "3 天"], [0, `${retentionDays} 天`]] as const;
  const [hours, setHours] = useState(24);
  const [confirmClear, setConfirmClear] = useState(false);
  const [recordCount, setRecordCount] = useState(0), [busy, setBusy] = useState(true), [issue, setIssue] = useState("");
  const [feedback, setFeedback] = useFeedback();
  useEffect(() => {
    let active = true;
    setBusy(true); setIssue("");
    read(hours).then(text => {
      if (!active) return;
      setRecordCount((JSON.parse(text) as { records: unknown[] }).records.length);
      if (storageLimited?.()) setIssue("存储空间受限，当前可导出已保留的记录");
    }).catch(() => { if (active) { setRecordCount(0); setIssue("记录读取失败，请重新打开窗口"); } }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [hours, read, storageLimited]);
  async function exportFile() {
    setBusy(true);
    try {
      const text = await read(hours), url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
      const link = document.createElement("a"); link.href = url; link.download = fileName; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({ message: "诊断文件已导出", tone: "success" });
    } catch { setIssue("导出失败，请重试"); } finally { setBusy(false); }
  }
  async function clear() {
    setBusy(true);
    try { await clearRecords(); setRecordCount(0); setIssue(""); setFeedback({ message: "诊断记录已清空", tone: "success" }); }
    catch { setIssue("清空失败，请重试"); } finally { setBusy(false); setConfirmClear(false); }
  }
  return <><div className="diagnostics-body">
        {source}
        <fieldset className="diagnostics-range"><legend>导出范围</legend>
          <Segmented label="诊断日志导出范围" options={ranges} value={hours} onChange={setHours} disabled={busy || confirmClear} />
        </fieldset>
        <p className="diagnostics-count" role="status">{busy ? "正在读取记录" : recordCount ? `所选范围内有 ${recordCount} 条记录` : "所选范围内暂无记录"}</p>
        {!confirmClear && <div className="diagnostics-privacy"><ShieldCheck size={16} /><p>{privacy}</p></div>}
        <InlineStatus show={Boolean(issue)}><p className="diagnostics-issue" role="status">{issue}</p></InlineStatus>
      </div>
      <footer className="diagnostics-footer">
        {confirmClear ? <>
          <p role="alert" id={warningId}>{clearWarning}</p>
          <button type="button" className="button secondary" autoFocus disabled={busy} onClick={() => setConfirmClear(false)}>取消</button>
          <button type="button" className="button secondary diagnostics-confirm" aria-describedby={warningId} disabled={busy} onClick={() => void clear()}>确认清空</button>
        </> : <>
          <button type="button" className="button secondary diagnostics-clear" disabled={busy || !recordCount} onClick={() => { setFeedback(null); setConfirmClear(true); }}><Trash2 size={15} />清空记录</button>
          <button type="button" className="button primary" disabled={busy || !recordCount} onClick={() => void exportFile()}><Download size={16} />导出日志</button>
        </>}
      </footer><AppFeedback feedback={feedback} onDismiss={() => setFeedback(null)} />
  </>;
}
