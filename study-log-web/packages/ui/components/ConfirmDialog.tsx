"use client";

import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { lockBodyScroll, useDialogExit } from "../hooks/use-dialog-exit";

export type ConfirmationOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
};

type ConfirmDialogProps = ConfirmationOptions & {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onDiscard?: () => void;
  busy?: boolean;
  children?: ReactNode;
};

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "确认",
  cancelLabel = "取消",
  tone = "default",
  onConfirm,
  onCancel,
  onDiscard,
  busy = false,
  children
}: ConfirmDialogProps) {
  const titleId = useId(), messageId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const { backdropRef, requestExit } = useDialogExit<HTMLDivElement>(cancelDialog);

  function cancelDialog() {
    if (!busyRef.current) requestExit(onCancel);
  }

  function confirmDialog() {
    if (busyRef.current) return;
    if (onDiscard) onConfirm();
    else requestExit(onConfirm);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    const frame = window.requestAnimationFrame(() => cancelRef.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(frame);
      unlock();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div ref={backdropRef} className="confirmation-backdrop" role="presentation" onMouseDown={cancelDialog}>
      <div
        className={`confirmation-dialog${onDiscard ? " confirmation-with-discard" : ""}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirmation-header">
          <h2 id={titleId}>{title}</h2>
          <button type="button" onClick={cancelDialog} disabled={busy} aria-label="关闭确认框"><X size={17} /></button>
        </div>
        <p id={messageId}>{message}</p>
        {children}
        <div className="confirmation-actions">
          {onDiscard && <button type="button" className="button secondary confirmation-discard" disabled={busy} onClick={onDiscard}>丢弃修改</button>}
          <button ref={cancelRef} type="button" className="button secondary" onClick={cancelDialog} disabled={busy}>{cancelLabel}</button>
          <button type="button" className={`button ${tone === "danger" ? "danger" : "primary"}`} onClick={confirmDialog} disabled={busy}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
