"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { IconButton } from "./Controls";
import type { LucideIcon } from "lucide-react";

type Props = {
  icon: LucideIcon;
  label: string;
  title?: string;
  group: string;
  active?: boolean;
  className?: string;
  panelClass?: string;
  children: (close: () => void) => ReactNode;
};

/** A non-modal group of commands anchored to its trigger. */
export function Popover({ icon, label, title, group, active = true, className, panelClass, children }: Props) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (!open) return;
    if (!active) { setOpen(false); return; }
    function outside(event: Event) {
      if (event.target instanceof Node && !anchor.current?.contains(event.target)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.isComposing && !event.defaultPrevented && !anchor.current?.closest("[inert]")) {
        // The innermost menu owns Escape before the parent dialog's focus trap.
        event.preventDefault();
        event.stopPropagation();
        close();
      }
    }
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("focusin", outside, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("focusin", outside, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open, active]);
  return <div className={["ui-menu", className].filter(Boolean).join(" ")} ref={anchor}>
    <IconButton ref={trigger} label={label} icon={icon} title={title ?? label} aria-expanded={open}
      aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}
      onKeyDown={event => {
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setOpen(true);
          requestAnimationFrame(() => anchor.current?.querySelector<HTMLElement>('[role="group"] button:not(:disabled)')?.focus());
        }
      }} />
    {open && active && <div className={["ui-popover", panelClass].filter(Boolean).join(" ")} id={id}
      role="group" aria-label={group} onKeyDown={event => {
        if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
        if (!items.length) return;
        event.preventDefault();
        const current = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
      }}>{children(close)}</div>}
  </div>;
}
