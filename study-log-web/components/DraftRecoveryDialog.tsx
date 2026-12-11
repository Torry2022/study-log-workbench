"use client";

import { useState } from "react";
import type { LocalDraft } from "@/lib/local-drafts";
import { ConfirmDialog } from "./ConfirmDialog";
import "@/app/draft-recovery.css";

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

  const description = (draft: LocalDraft) => `${draft.label}，暂存于 ${new Date(draft.updatedAt).toLocaleString("zh-CN", { hour12: false, timeZone: "Asia/Shanghai" })}`;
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

  return <ConfirmDialog open title="有未保存的编辑" message={drafts.length === 1 ? description(selected) : "选择要恢复或丢弃的草稿。"}
    confirmLabel="继续编辑" cancelLabel="保留草稿" busy={busy}
    onConfirm={() => void act(onResume)} onCancel={onKeep}
    onDiscard={() => void act(onDiscard)}>
    {drafts.length > 1 && <label className="draft-recovery-choice">草稿<select value={selected.id} disabled={busy}
      onChange={event => { setId(event.target.value); setError(""); }}>
      {drafts.map(draft => <option key={draft.id} value={draft.id}>{description(draft)}</option>)}
    </select></label>}
    {error && <p role="alert" className="draft-recovery-error">{error}</p>}
  </ConfirmDialog>;
}
