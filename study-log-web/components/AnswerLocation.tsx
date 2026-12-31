"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Dialog, type DialogHandle } from "@study-log/ui";
import { locateAnswer, type AnswerHit, type AnswerMismatch } from "@/lib/answer-location";

const reasons = {
  missing: "这条回答没有保存摘录，无法还原当时的依据。",
  changed: "当前原文与回答时的摘录未能完全对应，请对照原文核实。",
  ambiguous: "原文中有多处相同内容，无法确定回答引用的是哪一处。"
};

export function useAnswerLocation(active: boolean) {
  const dialog = useRef<DialogHandle>(null);
  const [review, setReview] = useState<{ reason: AnswerMismatch; label: string; excerpt?: string }>();
  const pending = useRef<((open: boolean) => void) | null>(null);
  function finish(open: boolean) {
    pending.current?.(open);
    pending.current = null;
    setReview(undefined);
  }
  useEffect(() => {
    if (!active) finish(false);
    return () => { pending.current?.(false); pending.current = null; };
  }, [active]);

  // Undefined means the user cancelled. Null opens the current document unmarked.
  async function verify(body: string, label: string, excerpt?: string, quote?: string, date?: string): Promise<AnswerHit | null | undefined> {
    const result = locateAnswer(body, excerpt, quote, date, !date);
    if (result.hit) return result.hit;
    const accepted = await new Promise<boolean>(resolve => {
      pending.current?.(false);
      pending.current = resolve;
      setReview({ reason: result.reason, label, excerpt });
    });
    return accepted ? null : undefined;
  }

  const prompt = review && <Dialog ref={dialog} kind="detail" title="核实来源" subtitle={review.label}
    onClose={() => finish(false)} closeLabel="取消">
    <div className="ui-dialog-content" style={{ overflowWrap: "anywhere" }}>
      <p>{reasons[review.reason]}</p>
      {review.excerpt && <>
        <h3>回答时的摘录</h3>
        <p style={{ whiteSpace: "pre-wrap" }}>{review.excerpt}</p>
      </>}
    </div>
    <footer className="ui-dialog-actions">
      <Button onClick={() => dialog.current?.exit()}>取消</Button>
      <Button variant="primary" onClick={() => dialog.current?.exit(() => finish(true))}>查看当前原文</Button>
    </footer>
  </Dialog>;
  return { verify, prompt };
}
