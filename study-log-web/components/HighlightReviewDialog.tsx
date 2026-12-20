"use client";

import { DialogFrame, DialogHeader, HighlightComparison, InlineStatus, useDialogExit } from "@study-log/ui";

import { Check, RefreshCw } from "lucide-react";
import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { HighlightingController } from "@/hooks/use-highlighting";
import "@/app/highlighting.css";

function ReviewContent({ highlighting }: { highlighting: HighlightingController }) {
  const [maximized, setMaximized] = useState(false);
  const closing = useRef(false);
  const { backdropRef, requestExit } = useDialogExit<HTMLDivElement>(close);
  const review = highlighting.review!;
  function close() {
    if (closing.current) return; closing.current = true;
    highlighting.cancel(); requestExit(highlighting.closeReview);
  }
  return <DialogFrame title="AI 重点标注差异查看" kind="work" backdropRef={backdropRef} onClose={close}
    backdropClass="highlight-review-overlay" className={`diff-dialog resizable${maximized ? " maximized" : ""}`}>
      <DialogHeader title="重点标注浏览" subtitle={`已标注 ${review.boldCount} 处重点，模型为 ${review.model}`}
        onClose={close} closeLabel="关闭差异查看" resize={{ name: "重点标注", maximized, onToggle: () => setMaximized(value => !value) }} />
      {(review.warnings.length > 0 || highlighting.status || highlighting.stale) && <div className="diff-warnings" role={highlighting.statusKind === "error" ? "alert" : "status"}>
        {review.warnings.map((warning, index) => <p className="status-line warning" key={`${index}:${warning}`}>{warning}</p>)}
        <InlineStatus show={Boolean(highlighting.status)}><p className={`status-line ${highlighting.statusKind}`}>{highlighting.status}</p></InlineStatus>
        <InlineStatus show={Boolean(highlighting.stale && !highlighting.status)}><p className="status-line warning">当前编辑草稿已变化，请重新标注后再应用。</p></InlineStatus>
      </div>}
      <HighlightComparison original={review.original} highlighted={review.highlighted} labels={["原文", "标注后"]} />
      <div className="diff-actions"><button className="button secondary" type="button" disabled={highlighting.busy || !highlighting.configured || Boolean(highlighting.inputProblem)} onClick={() => void highlighting.request()}><RefreshCw size={15} />{highlighting.busy ? "标注中" : "重新标注"}</button><button className="button secondary" type="button" onClick={close}>关闭</button><button className="button primary" type="button" disabled={highlighting.busy || highlighting.stale || review.original === review.highlighted} onClick={() => void highlighting.apply()}><Check size={15} />应用到当前草稿</button></div>
  </DialogFrame>;
}

export function HighlightReviewDialog({ highlighting }: { highlighting: HighlightingController }) {
  return highlighting.active && highlighting.visible && highlighting.review ? createPortal(<ReviewContent highlighting={highlighting} />, document.body) : null;
}
