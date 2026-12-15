"use client";

import { DialogFrame, DialogHeader, InlineStatus, WorkspaceState, useDialogExit } from "@study-log/ui";

import { ArchiveRestore, DatabaseBackup, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BackupDiffViewer } from "@/components/BackupDiffViewer";
import { restoreLogDay, type BackupPreview } from "@/lib/log-writes";
import { ApiRequestError, requestJson } from "@/lib/client-http";
import type { DayEntry } from "@/lib/types";
import "@/app/backup.css";

interface BackupVersion {
  id: string;
  kind: "write";
  createdAt: string;
  sizeBytes: number;
  fileName: string;
}
interface BackupOverview { write: BackupVersion[]; nextCursor: string | null }
export interface BackupDialogProps {
  date: string;
  active?: boolean;
  onClose: () => void;
  beforeRestore: () => Promise<boolean>;
  onRestored: (day: DayEntry) => void;
}

const shanghaiTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});

function formatDateTime(value: string): string {
  return shanghaiTime.format(new Date(value)).replaceAll("/", "-");
}

function versionLabel(version: BackupVersion, versions: BackupVersion[]): string {
  const time = formatDateTime(version.createdAt);
  const matches = versions.filter(item => item.createdAt.slice(0, 19) === version.createdAt.slice(0, 19));
  if (matches.length < 2) return time;
  return `${time}（第 ${matches.findIndex(item => item.id === version.id) + 1} 份）`;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
function BackupState({ kind, title, onRetry, compact = false }: {
  kind: "loading" | "error" | "empty"; title: string; onRetry?: () => void; compact?: boolean;
}) {
  return <WorkspaceState kind={kind} layout={compact ? "compact" : "panel"} title={title}
    className={compact ? "backup-dialog-loading" : "backup-preview-empty"}
    actions={onRetry && <button type="button" className="button secondary" onClick={onRetry}><RefreshCw size={14} />重试</button>} />;
}

export function BackupDialog({ date, active = true, onClose, beforeRestore, onRestored }: BackupDialogProps) {
  const [versions, setVersions] = useState<BackupVersion[]>([]);
  const [selected, setSelected] = useState<BackupVersion | null>(null);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState<"confirming" | "restoring" | null>(null);
  const [conflict, setConflict] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [versionsExpanded, setVersionsExpanded] = useState(true);
  const [error, setError] = useState("");
  const [listError, setListError] = useState("");
  const [listRetry, setListRetry] = useState(0);
  const cursor = useRef<string | null | undefined>(undefined);
  const listRequest = useRef<AbortController | null>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const restoreRequest = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const closing = useRef(false);
  const latest = useRef({ date, active, onClose, onRestored });
  latest.current = { date, active, onClose, onRestored };
  const { backdropRef, requestExit } = useDialogExit<HTMLDivElement>(closeDialog);

  function current(controller: AbortController) {
    return !controller.signal.aborted && latest.current.active && latest.current.date === date && !closing.current;
  }
  function closeDialog() {
    if (busyRef.current || closing.current) return;
    closing.current = true;
    listRequest.current?.abort();
    previewRequest.current?.abort();
    requestExit(() => { if (latest.current.active && latest.current.date === date) latest.current.onClose(); });
  }

  useEffect(() => {
    cursor.current = undefined;
    closing.current = false;
    busyRef.current = false;
    setVersions([]); setSelected(null); setPreview(null);
    setPreviewLoading(false); setBusy(null); setConflict(false);
    setError(""); setListError(""); setVersionsExpanded(true);
    return () => {
      listRequest.current?.abort();
      previewRequest.current?.abort();
      restoreRequest.current?.abort();
    };
  }, [date, active]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    listRequest.current = controller;
    setLoading(true); setListError("");
    // Continue bounded server pages automatically, retaining already-loaded
    // versions and the failed cursor so a retry does not discard a comparison.
    void (async () => {
      try {
        do {
          const params = new URLSearchParams({ date });
          if (cursor.current) params.set("cursor", cursor.current);
          const { backup } = await requestJson<{ backup: BackupOverview }>(`/api/backups?${params}`, { signal: controller.signal });
          if (!current(controller)) return;
          setVersions(items => [...items, ...backup.write]);
          cursor.current = backup.nextCursor;
        } while (cursor.current);
      } catch (loadError) {
        if (current(controller)) setListError(loadError instanceof Error ? loadError.message : "读取历史版本失败");
      } finally {
        if (current(controller)) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [date, active, listRetry]);

  async function selectVersion(version: BackupVersion) {
    if (!active || busyRef.current || closing.current) return;
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setSelected(version); setVersionsExpanded(false); setPreview(null); setPreviewLoading(true);
    setError(""); setConflict(false);
    try {
      const params = new URLSearchParams({ date, kind: "write", id: version.id });
      const { preview: result } = await requestJson<{ preview: BackupPreview }>(`/api/backups/preview?${params}`, { signal: controller.signal });
      if (result?.date !== date || result.kind !== version.kind || result.id !== version.id ||
          typeof result.currentContent !== "string" || typeof result.historicalContent !== "string") {
        throw new Error("未能核对所选版本，请重试");
      }
      if (current(controller)) setPreview(result);
    } catch (previewError) {
      if (current(controller)) setError(previewError instanceof Error ? previewError.message : "读取历史版本失败");
    } finally {
      if (current(controller)) setPreviewLoading(false);
    }
  }

  async function restoreSelected() {
    if (!selected || !preview || conflict || busyRef.current || !active || closing.current) return;
    const controller = new AbortController();
    restoreRequest.current = controller;
    // Lock before awaiting the parent confirmation: double-clicks cannot open
    // two confirmations or issue two writes using the same preview.
    busyRef.current = true; setBusy("confirming"); setError("");
    try {
      if (!(await beforeRestore()) || !current(controller)) return;
      setBusy("restoring");
      const day = await restoreLogDay(preview, controller.signal);
      if (!current(controller)) return;
      latest.current.onRestored(day);
      closing.current = true;
      requestExit(() => { if (latest.current.active && latest.current.date === date) latest.current.onClose(); });
    } catch (restoreError) {
      if (current(controller)) {
        setError(restoreError instanceof Error ? restoreError.message : "恢复失败");
        if (restoreError instanceof ApiRequestError && restoreError.status === 409) setConflict(true);
      }
    } finally {
      if (restoreRequest.current === controller && !controller.signal.aborted) {
        busyRef.current = false; setBusy(null);
      }
    }
  }

  if (!active) return null;
  return (
    <DialogFrame title="日志历史版本" kind={selected || maximized ? "work" : "detail"}
      backdropRef={backdropRef} onClose={closeDialog} backdropClass="backup-dialog-backdrop"
      className={`backup-dialog resizable${maximized ? " maximized" : ""}`}>
        <DialogHeader title="日志历史版本" subtitle={date + " 的日志"} icon={DatabaseBackup} onClose={closeDialog}
          busy={Boolean(busy)} resize={{ name: "历史版本", maximized, onToggle: () => setMaximized(value => !value) }} />
        <div className="backup-dialog-content">
          <InlineStatus show={Boolean(preview && error)}><div className="backup-dialog-error" role="alert">{error}</div></InlineStatus>
          {selected && <button className="button secondary backup-version-toggle" type="button" disabled={Boolean(busy)} aria-expanded={versionsExpanded} aria-controls="backup-versions" onClick={() => setVersionsExpanded(value => !value)}>
            <span>{versionLabel(selected, versions)}</span>
            <span>{versionsExpanded ? "收起列表" : "更换版本"}</span>
          </button>}
          <div className="backup-dialog-main" data-versions-expanded={versionsExpanded}>
            <aside id="backup-versions" className="backup-version-panel">
              <section className="backup-version-group"><header><strong>保存前版本</strong><span>最近 20 个不同的日志版本</span></header>
                <div className="backup-version-list">{versions.map(item => <button className={selected?.id === item.id ? "active" : ""} type="button" key={item.id} onClick={() => void selectVersion(item)} disabled={Boolean(busy)} aria-pressed={selected?.id === item.id}><span>{versionLabel(item, versions)}</span><small>{formatSize(item.sizeBytes)}</small></button>)}</div>
                {loading ? <BackupState kind="loading" title={versions.length ? "正在读取更早版本" : "正在读取历史版本"} compact /> : listError ? <BackupState kind="error" title={listError} onRetry={() => setListRetry(value => value + 1)} compact /> : !versions.length && <p className="backup-version-empty">暂无历史版本</p>}
              </section>
            </aside>
            <section className="backup-preview-panel">
              {previewLoading ? <BackupState kind="loading" title="正在读取历史日志" /> : preview ? <>
                <BackupDiffViewer key={`${preview.id}:${preview.currentVersion}:${preview.backupVersion}`} currentContent={preview.currentContent} historicalContent={preview.historicalContent} historicalLabel={selected ? versionLabel(selected, versions) : "历史版本"} />
                <footer className="backup-dialog-actions"><p>{conflict ? "重新预览只会更新对比内容，不会修改日志。" : "仅恢复所选日期，其他日期保持不变。"}</p>
                  {conflict ? <button className="button secondary" type="button" onClick={() => selected && void selectVersion(selected)}><RefreshCw size={16} />重新预览</button> : <button className="button primary" type="button" onClick={() => void restoreSelected()} disabled={Boolean(busy)}><ArchiveRestore size={16} />{busy === "confirming" ? "等待确认" : busy === "restoring" ? "恢复中" : "恢复此版本"}</button>}
                </footer>
              </> : selected && error ? <BackupState kind="error" title={error} onRetry={() => void selectVersion(selected)} /> : <BackupState kind="empty" title="选择一个版本，查看历史内容" />}
            </section>
          </div>
        </div>
    </DialogFrame>
  );
}
