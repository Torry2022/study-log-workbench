"use client";

import { DialogFrame, DialogHeader, WorkspaceState, useDialogExit } from "@study-log/ui";
import { DatabaseBackup, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BackupDiffViewer, useRevisionPreview, type Ask } from "./BackupDiffViewer";
import { readForReview, restoreLogDay, type BackupPreview } from "@/lib/log-writes";
import { ApiRequestError, requestJson } from "@/lib/client-http";
import { toEditableDayBody } from "@/lib/day-content";
import { useSavedDrafts } from "@/hooks/use-draft-recovery";
import type { DayEntry } from "@/lib/types";

interface BackupVersion {
  id: string;
  kind: BackupPreview["kind"];
  createdAt: string;
}
interface BackupOverview {
  instanceId?: string;
  versions: BackupVersion[];
  unavailable?: number;
  nextCursor: string | null;
  runs?: { status: string; finishedAt: string; uploadedToOss?: boolean; durationSeconds?: number }[];
}
export interface BackupDialogProps {
  date: string;
  scope: string;
  instanceId?: string;
  draft?: string;
  confirm: Ask;
  onClose: () => void;
  onRestored: (day: DayEntry) => void;
  onEdit: (value: string, day?: DayEntry) => void;
}

const shanghaiTime = new Intl.DateTimeFormat("zh-CN", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});
function formatTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "时间未记录" : shanghaiTime.format(date).replaceAll("/", "-");
}
function versionLabel(version: BackupVersion, versions: BackupVersion[]) {
  const time = formatTime(version.createdAt);
  const matches = versions.filter(item => item.createdAt.slice(0, 19) === version.createdAt.slice(0, 19));
  if (matches.length < 2) return time;
  return time + "（第 " + (matches.indexOf(version) + 1) + " 份）";
}
function BackupState({ kind, title, onRetry }: { kind: "error" | "empty" | "loading"; title: string; onRetry?: () => void }) {
  return <WorkspaceState kind={kind} layout="compact" title={title} className="backup-dialog-loading"
    actions={onRetry && <button type="button" className="button secondary" onClick={onRetry}><RefreshCw size={14} />重试</button>} />;
}

export function BackupDialog({ date, scope, instanceId, draft, onClose, onEdit, onRestored, confirm }: BackupDialogProps) {
  const [versions, setVersions] = useState<BackupVersion[]>([]);
  const [selected, setSelected] = useState<BackupVersion | null>(null);
  const [run, setRun] = useState<NonNullable<BackupOverview["runs"]>[number]>();
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [busy, setBusy] = useState<"confirming" | "restoring" | null>(null);
  const [conflict, setConflict] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState("");
  const [unavailable, setUnavailable] = useState(false);
  const [listError, setListError] = useState("");
  const [listRequest, loadMore] = useState(0);
  const cursor = useRef<string | null>(null);
  const previewRequest = useRef<AbortController | null>(null);
  const lifetime = useRef<AbortController | null>(null);
  const busyRef = useRef(false);
  const closing = useRef(false);
  const first = useRef(true);
  const previewState = useRevisionPreview(confirm);
  const { readTarget } = useSavedDrafts(scope, false);
  const live = useRef({ date, scope, draft, onClose, onRestored, onEdit });
  live.current = { date, scope, draft, onClose, onRestored, onEdit };
  const { backdropRef, requestExit } = useDialogExit<HTMLDivElement>(closeDialog);
  function current() {
    return !closing.current && !lifetime.current?.signal.aborted && live.current.date === date && live.current.scope === scope;
  }
  function exit() {
    closing.current = true;
    previewRequest.current?.abort();
    requestExit(() => { if (live.current.date === date && live.current.scope === scope) live.current.onClose(); });
  }
  async function closeDialog() {
    if (!busyRef.current && current() && await previewState.canLeave() && current()) exit();
  }
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => { controller.abort(); previewRequest.current?.abort(); };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setListError("");
    void (async () => {
      try {
        do {
          const params = new URLSearchParams({ date, history: "1" });
          if (cursor.current) params.set("cursor", cursor.current);
          const { backup } = await requestJson<{ backup: BackupOverview }>("/api/backups?" + params, { signal: controller.signal });
          if (controller.signal.aborted || !current()) return;
          if (backup.instanceId !== instanceId || !Array.isArray(backup.versions)) throw Error("无法核对当前工作台的历史版本。");
          if (backup.unavailable) setUnavailable(true);
          if (backup.runs?.length) setRun(backup.runs[0]);
          cursor.current = backup.nextCursor;
          const items = backup.versions;
          if (!items.length) continue;
          setVersions(old => [...old, ...items]);
          if (first.current) { first.current = false; void selectVersion(items[0]); }
          break;
        } while (cursor.current);
      } catch (cause) {
        if (current() && !controller.signal.aborted) setListError(cause instanceof Error ? cause.message : "读取历史版本失败");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
    // Each date and scope mounts a fresh dialog. Only request the next page on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRequest, date, instanceId]);

  async function selectVersion(version: BackupVersion) {
    if (!current() || busyRef.current || previewState.active) return;
    previewRequest.current?.abort();
    const controller = new AbortController();
    previewRequest.current = controller;
    setSelected(version); setExpanded(false); setPreview(null); setPreviewLoading(true);
    setError(""); setConflict(false);
    try {
      const params = new URLSearchParams({ date, kind: version.kind, id: version.id });
      const { preview: result } = await requestJson<{ preview: BackupPreview }>("/api/backups/preview?" + params, { signal: controller.signal });
      if (result?.date !== date || result.kind !== version.kind || result.id !== version.id || result.instanceId !== instanceId ||
          typeof result.currentContent !== "string" || typeof result.historicalContent !== "string" ||
          !result.currentFileName || !result.backupVersion || result.dayVersion === undefined) {
        throw Error("未能核对所选版本，请重试");
      }
      if (current() && !controller.signal.aborted) setPreview(result);
    } catch (cause) {
      if (current() && !controller.signal.aborted) setError(cause instanceof Error ? cause.message : "读取历史版本失败");
    } finally {
      if (current() && !controller.signal.aborted) setPreviewLoading(false);
    }
  }

  async function guardDraft() {
    if (!scope) throw Error("无法确认本机草稿归属，请检查连接。");
    if (draft === undefined && await readTarget("log", date)) {
      throw Error("这一天还有保留的草稿。请先回到编辑区查看草稿，再打开历史版本。");
    }
    if (draft !== live.current.draft) throw Error("编辑内容已变，请重新预览。");
  }
  async function apply(value: string) {
    if (!preview || busyRef.current || !current()) return;
    const next = await readForReview(date, instanceId);
    if (!next || next.version !== preview.dayVersion || next.fileName !== preview.currentFileName || next.exists !== preview.currentExists) {
      throw Error("当前版本无法确认或已变化。请保留预览中的修改，重新选择版本后核对。");
    }
    await guardDraft();
    if (!current()) return;
    // Keep an unsaved editor's original basis so a concurrent edit still conflicts on save.
    live.current.onEdit(value, draft === undefined ? next : undefined);
    exit();
  }
  async function restoreSelected() {
    if (!preview?.canRestore || conflict || busyRef.current || !current()) return;
    busyRef.current = true; setBusy("confirming"); setError("");
    try {
      await guardDraft();
      if (!current() || !await confirm({ title: "恢复整日日志？", message: draft !== undefined
        ? "确认恢复会放弃本机草稿，并替换 " + date + " 的整篇日志。其他日期保持不变。"
        : "恢复将替换 " + date + " 的整篇日志。当前已保存的版本会先备份，其他日期保持不变。",
        confirmLabel: draft !== undefined ? "放弃草稿并恢复" : "确认恢复", tone: "danger" })) return;
      await guardDraft();
      if (!current()) return;
      setBusy("restoring");
      const day = await restoreLogDay(preview, lifetime.current!.signal);
      if (!current()) return;
      live.current.onRestored(day);
      exit();
    } catch (cause) {
      if (current()) {
        setError(cause instanceof Error ? cause.message : "恢复失败");
        if (cause instanceof ApiRequestError && cause.status === 409) setConflict(true);
      }
    } finally {
      busyRef.current = false;
      if (current()) setBusy(null);
    }
  }

  return <DialogFrame title="日志历史版本" kind="work" backdropRef={backdropRef} onClose={closeDialog}
    backdropClass="backup-dialog-backdrop" className={"backup-dialog resizable" + (maximized ? " maximized" : "")}>
    <DialogHeader title="日志历史版本" subtitle={date + " 的日志"} icon={DatabaseBackup} onClose={closeDialog}
      busy={Boolean(busy)} resize={{ name: "历史版本", maximized, onToggle: () => setMaximized(value => !value) }} />
    <div className="backup-dialog-content">
      {selected && !previewState.active && <button className="button secondary backup-version-toggle" type="button" disabled={Boolean(busy)}
        aria-expanded={expanded} aria-controls="backup-versions" onClick={() => setExpanded(value => !value)}>
        <span>{versionLabel(selected, versions)}</span><span>{expanded ? "收起列表" : "更换版本"}</span>
      </button>}
      <div className="backup-dialog-main" data-versions-expanded={expanded || !selected} data-list-only={!selected}>
        <aside id="backup-versions" className="backup-version-panel">
          <div className="backup-version-group">
            <header><strong>留档时间</strong><span>仅列出与当前已保存内容不同的版本</span>
              {unavailable && <span>部分留档无法读取。</span>}</header>
            <div className="backup-version-list">{versions.map(item => <button type="button" key={item.kind + item.id}
              disabled={Boolean(busy) || previewState.active} aria-pressed={item === selected}
              onClick={() => void selectVersion(item)}>
              <span>{versionLabel(item, versions)}</span><small>{item.kind === "write" ? "保存前" : "定期备份"}</small>
            </button>)}</div>
            {loading ? <BackupState kind="loading" title={versions.length ? "正在读取更早版本" : "正在读取历史版本"} />
              : listError ? <BackupState kind="error" title={listError} onRetry={() => loadMore(x => x+1)} />
              : cursor.current ? <button className="button secondary" type="button" onClick={() => loadMore(x => x+1)}>更早版本</button>
              : !versions.length && <p className="backup-version-empty">{unavailable ? "暂未找到可读的不同版本" : "暂无不同的历史版本"}</p>}
            {run && <small className="backup-last-run">
              <strong>{run.status === "success" ? "最近一次备份成功" : "最近一次备份失败"}</strong>
              <span>{formatTime(run.finishedAt)}</span>
              {typeof run.durationSeconds === "number" && <span>耗时 {run.durationSeconds} 秒</span>}
              <span>{run.uploadedToOss ? "已上传 OSS" : "未上传 OSS"}</span>
            </small>}
          </div>
        </aside>
        <section className="backup-preview-panel">
          {error && preview && <p role="alert" className="backup-dialog-error">{error}</p>}
          {previewLoading ? <BackupState kind="loading" title="正在读取历史日志" /> : preview ? <>
            {!previewState.active && (preview.identical || preview.restoreIssue || draft !== undefined) &&
              <div className="revision-notice">{preview.identical ? "这个版本与已保存内容相同。" : preview.restoreIssue || "正在与未保存的编辑稿对比。选取部分内容不会直接保存。"}</div>}
            <BackupDiffViewer key={preview.id} disabled={Boolean(busy)}
              current={draft ?? toEditableDayBody(date, preview.currentContent).replace(/\r\n?/g, "\n")}
              incoming={toEditableDayBody(date, preview.historicalContent).replace(/\r\n?/g, "\n")}
              currentLabel={draft === undefined ? "已保存" : "编辑稿"} incomingLabel="历史版本"
              previewState={previewState} onApply={!conflict && !preview.identical ? apply : undefined}
              actions={conflict
                ? <button className="button secondary" type="button" onClick={() => selected && void selectVersion(selected)}>重新预览</button>
                : preview.canRestore && <button className="button secondary" type="button" onClick={() => void restoreSelected()} disabled={Boolean(busy)}>
                    {busy === "confirming" ? "等待确认" : busy === "restoring" ? "恢复中" : "恢复整日"}</button>} />
          </> : selected && error && <BackupState kind="error" title={error} onRetry={() => void selectVersion(selected)} />}
        </section>
      </div>
    </div>
  </DialogFrame>;
}
