"use client";

import { ChevronRight, FileText } from "lucide-react";
import { useState } from "react";
import type { LocalDraft } from "@/lib/local-drafts";
import { ConfirmDialog } from "./ConfirmDialog";
import "@/app/draft-recovery.css";

function timestamp(draft: LocalDraft) {
  const date = new Date(draft.updatedAt).toLocaleString("zh-CN", { hour12: false, timeZone: "Asia/Shanghai" });
  return "暂存于 " + date;
}

export function NewNoteDraftRow({ draft, onOpen }: { draft: LocalDraft; onOpen: () => void }) {
  return <button className="button secondary note-local-draft" type="button" onClick={onOpen}>
    <FileText size={16} aria-hidden="true" />
    <span className="note-local-draft-title">{draft.label}</span>
    <small>草稿</small>
    <ChevronRight size={15} aria-hidden="true" />
  </button>;
}

function draftType(draft: LocalDraft) { return draft.kind === "log" ? "日志草稿" : "随记草稿"; }

export function DraftRecoveryDialog({ drafts, onKeep, onResume, onDiscard }: {
  drafts: LocalDraft[];
  onKeep: () => void;
  onResume: (draft: LocalDraft) => Promise<boolean>;
  onDiscard: (draft: LocalDraft) => Promise<void>;
}) {
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selected = drafts.find(item => item.id === id) ?? drafts[0];
  if (!selected) return null;

  const returnHint = selected.kind === "log" ? "保留后，编辑这篇日志时会恢复草稿。" :
    selected.target ? "保留后，编辑这条随记时会恢复草稿。" : "保留后，可从随记列表打开这份草稿。";

  async function act(action: (draft: LocalDraft) => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (await action(selected) === false) setError("未能打开这份草稿，请重试");
    }
    catch { setError("草稿操作未完成，请重试"); }
    finally { setBusy(false); }
  }

  return <ConfirmDialog open title={drafts.length === 1 ? draftType(selected) : "有未保存的草稿"} message="上次编辑的内容还没有保存，草稿已暂存在这台设备上。"
    confirmLabel="继续编辑" cancelLabel="保留草稿" busy={busy}
    onConfirm={() => void act(onResume)} onCancel={onKeep}
    onDiscard={() => void act(onDiscard)}>
    <div className="draft-recovery-record">
      {drafts.length > 1 ? <label className="draft-recovery-choice">草稿<select value={selected.id} disabled={busy}
        onChange={event => { setId(event.target.value); setError(""); }}>
        {drafts.map(draft => <option key={draft.id} value={draft.id}>{draftType(draft)}：{draft.label}，{timestamp(draft)}</option>)}
      </select></label> : <>
        <strong>{selected.label}</strong>
        <small>{timestamp(selected)}</small>
      </>}
    </div>
    <p className="draft-recovery-hint">{returnHint}</p>
    {error && <p role="alert" className="draft-recovery-error">{error}</p>}
  </ConfirmDialog>;
}
