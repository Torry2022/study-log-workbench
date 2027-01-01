"use client";

import { useEffect, useRef, useState } from "react";
import { DialogFrame, DialogHeader, useDialogExit } from "@study-log/ui";
import { assessDay, baseOf, matchesSubmission, reviewMessages, type DayBasis, type LogReviewRequired } from "@/lib/log-revision";
import { readForReview } from "@/lib/log-writes";
import type { DayEntry } from "@/lib/types";
import { BackupDiffViewer, useRevisionPreview, type Ask } from "./BackupDiffViewer";

export interface LogReview {
  date: string;
  instanceId?: string;
  base?: DayBasis;
  submitted: string;
  error: LogReviewRequired;
}

export function LogReviewDialog({ review, body, onClose, onConfirmed, onEdit, confirm }: {
  review: LogReview;
  body: string;
  onClose: () => void;
  onConfirmed: (day: DayEntry) => void;
  onEdit: (body: string, day: DayEntry) => void;
  confirm: Ask;
}) {
  const [latest, setLatest] = useState(review.error.latest);
  const [reason, setReason] = useState(review.error.reason);
  const [busy, setBusy] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const [copy, setCopy] = useState("");
  const previewState = useRevisionPreview(confirm);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const base = review.base;
  const current = latest?.exists ? baseOf(latest).body : "";
  const available = !!latest?.exists && reason !== "moved";
  const { backdropRef, requestExit } = useDialogExit<HTMLDivElement>(close);
  async function close() {
    if (!busy && await previewState.canLeave() && open.current) requestExit(onClose);
  }
  async function recheck() {
    setBusy(true);
    const next = await readForReview(review.date, review.instanceId).catch(() => null);
    if (!open.current) return;
    setBusy(false);
    setLatest(next);
    if (next && matchesSubmission(next, review.submitted, base)) {
      onConfirmed(next);
      return;
    }
    setReason(next ? assessDay(base, next) : "unavailable");
  }
  async function apply(value: string) {
    const next = await readForReview(review.date, review.instanceId);
    if (!open.current) return;
    if (!next || !latest || next.version !== latest.version || next.fileName !== latest.fileName || !next.exists) {
      throw Error("当前版本无法确认或已变化。请保留预览中的修改，返回对比后重新核对。");
    }
    onEdit(value, next);
  }
  return <DialogFrame backdropRef={backdropRef} title="核对修改" kind="work" onClose={close}
    className={"log-review resizable" + (maximized ? " maximized" : "")}>
    <DialogHeader title="核对修改" subtitle={review.date} onClose={close}
      resize={{ name: "核对修改", maximized, onToggle: () => setMaximized(value => !value) }} />
    <div className="revision-body">
      {!previewState.active && <div className="revision-notice" role="status">{copy || reviewMessages[reason]}</div>}
      <BackupDiffViewer conflictReview key={JSON.stringify([latest?.fileName, latest?.version, body])}
        current={current} incoming={body} currentLabel="已保存" incomingLabel="本机草稿" base={base?.exists ? base.body : undefined}
        disabled={busy} previewState={previewState} onApply={available ? apply : undefined}
        actions={<>
          <button type="button" className="button ghost" onClick={async () => {
            try { await navigator.clipboard.writeText(body); setCopy("已复制本机草稿"); }
            catch { setCopy("无法直接复制，请在本机草稿中选中正文复制。"); }
          }}>复制草稿</button>
          <button type="button" className="button secondary" disabled={busy} onClick={recheck}>{busy ? "核对中" : "重新核对"}</button>
          <button type="button" className="button secondary" onClick={close}>继续编辑</button>
        </>} />
    </div>
  </DialogFrame>;
}
