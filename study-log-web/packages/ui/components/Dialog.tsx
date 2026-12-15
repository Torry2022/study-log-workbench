"use client";

import { ArrowLeft, Maximize2, Minimize2, X, type LucideIcon } from "lucide-react";
import { useImperativeHandle, useLayoutEffect, type ReactNode, type Ref } from "react";
import { lockBodyScroll, useDialogExit } from "../hooks/use-dialog-exit";

type Kind = "form" | "compact" | "detail" | "reading" | "settings" | "work" | "picker";
type FrameProps = {
  title: string;
  kind: Kind;
  quick?: boolean;
  className?: string;
  backdropClass?: string;
  panelRef?: Ref<HTMLElement>;
  page?: string;
  children: ReactNode;
  onClose: () => void;
};

/** Use for work windows that provide their own title bar, resizing or async dismissal. */
export function DialogFrame({ title, kind, quick, className = "", backdropClass = "", panelRef, page,
  children, onClose, backdropRef }: FrameProps & { backdropRef: Ref<HTMLDivElement> }) {
  useLayoutEffect(() => lockBodyScroll(), []);
  return <div ref={backdropRef} className={`ui-backdrop ${backdropClass}`.trim()} role="presentation"
    onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={panelRef} className={`ui-dialog ${className}`.trim()} data-kind={kind} data-quick={quick || undefined}
      data-page={page} role="dialog" aria-modal="true" aria-label={title}>
      {children}
    </section>
  </div>;
}

export type DialogHandle = { exit: (afterExit?: () => void) => void };

type DialogProps = FrameProps & {
  ref?: Ref<DialogHandle>;
  icon?: LucideIcon;
  closeLabel?: string;
  headerAction?: ReactNode;
  resize?: { name: string; maximized: boolean; onToggle: () => void };
  subtitle?: string;
  busy?: boolean;
  onBack?: () => void;
  onEscape?: () => void;
  beforeClose?: () => boolean;
};

export function Dialog({ ref, icon, closeLabel, headerAction, resize, subtitle, busy, onBack, beforeClose, onClose,
  onEscape, children, ...frame }: DialogProps) {
  const { backdropRef, requestExit } = useDialogExit(onEscape ?? close);
  function close() {
    if (!busy && (!beforeClose || beforeClose())) requestExit(onClose);
  }
  useImperativeHandle(ref, () => ({ exit: (done = onClose) => requestExit(done) }), [onClose, requestExit]);

  return <DialogFrame {...frame} backdropRef={backdropRef} onClose={close}>
    <DialogHeader title={frame.title} icon={icon} subtitle={subtitle} busy={busy} closeLabel={closeLabel}
      headerAction={headerAction} resize={resize} onBack={onBack} onClose={close} />
    {children}
  </DialogFrame>;
}

export function DialogHeader({ title, icon: Icon, subtitle, busy, closeLabel, headerAction, resize, onBack, onClose }:
  Pick<DialogProps, "title" | "icon" | "subtitle" | "busy" | "closeLabel" | "headerAction" | "resize" | "onBack" | "onClose">) {
  return <header className="ui-dialog-header">
    <div>
      {onBack && <button type="button" className="ui-dialog-back" aria-label="返回" onClick={onBack}><ArrowLeft size={18} /></button>}
      {Icon && <span className="ui-dialog-icon" aria-hidden="true"><Icon size={20} /></span>}
      <div><h2>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
    </div>
    {headerAction}
    {resize && <button type="button" className="ui-dialog-resize" onClick={resize.onToggle}
      aria-label={(resize.maximized ? "还原" : "最大化") + resize.name + "窗口"} title={resize.maximized ? "还原" : "最大化"}>
      {resize.maximized ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
    </button>}
    <button type="button" aria-label={closeLabel ?? "关闭" + title} disabled={busy} onClick={onClose}><X size={18} /></button>
  </header>;
}

export function Sheet({ title, onClose, className = "", children }: {
  title: string;
  onClose: () => void;
  className?: string;
  children: (close: () => void) => ReactNode;
}) {
  const { backdropRef, requestExit } = useDialogExit(close);
  function close() { requestExit(onClose); }
  useLayoutEffect(() => lockBodyScroll(), []);
  return <div className="mobile-sheet-backdrop" role="presentation" ref={backdropRef}
    onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <section className={`mobile-action-sheet ${className}`.trim()} role="dialog" aria-modal="true" aria-label={title}>
      {children(close)}
    </section>
  </div>;
}
