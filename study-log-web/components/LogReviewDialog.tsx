"use client";

import { useEffect, useRef, useState } from "react";
import { Dialog, Segmented } from "@study-log/ui";
import { assessDay, baseOf, matchesSubmission, reviewMessages, type DayBasis, type LogReviewRequired } from "@/lib/log-revision";
import { readForReview } from "@/lib/log-writes";
import type { DayEntry } from "@/lib/types";
import "@/app/draft-recovery.css";

export interface LogReview {
  date: string;
  instanceId?: string;
  base?: DayBasis;
  submitted: string;
  error: LogReviewRequired;
}

export function LogReviewDialog({ review, body, onClose, onConfirmed }: {
  review: LogReview;
  body: string;
  onClose: () => void;
  onConfirmed: (day: DayEntry) => void;
}) {
  const [latest, setLatest] = useState(review.error.latest);
  const [reason, setReason] = useState(review.error.reason);
  const [tab, setTab] = useState("current");
  const [busy, setBusy] = useState(false);
  const [copy, setCopy] = useState("");
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => { open.current = false; }; }, []);
  const base = review.base;
  const options: [string, string][] = [["local", "本机草稿"], ["current", "已保存"]];
  if (base?.exists) options.push(["base", "编辑前"]);
  const current = !latest ? "暂时读不到已保存的内容。" : latest.exists ? baseOf(latest).body : "这一天没有已保存的日志。";
  const text = tab === "local" ? body : tab === "base" ? base?.body : current;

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

  return <Dialog title="核对日志" subtitle={review.date} kind="reading" onClose={onClose}>
    <div className="ui-dialog-content log-review">
      <p role="status">{reviewMessages[reason]}</p>
      <Segmented label="查看日志版本" value={tab} options={options} onChange={setTab} />
      <pre key={tab} tabIndex={0}>{text || "正文为空"}</pre>
      {copy && <small role="status">{copy}</small>}
    </div>
    <div className="ui-dialog-actions log-review-actions">
      <button type="button" className="button secondary" onClick={async () => {
        try { await navigator.clipboard.writeText(body); setCopy("已复制本机草稿"); }
        catch { setTab("local"); setCopy("无法直接复制，请选中正文复制。"); }
      }}>复制草稿</button>
      <button type="button" className="button secondary" disabled={busy} onClick={recheck}>{busy ? "核对中" : "重新核对"}</button>
      <button type="button" className="button primary" onClick={onClose}>继续编辑</button>
    </div>
  </Dialog>;
}
