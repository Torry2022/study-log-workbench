"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";

type SidebarProps = ComponentPropsWithRef<"aside"> & {
  collapsed: boolean;
  mobile?: { open: boolean; title: string; description?: string; onClose: () => void };
};

export function WorkspaceSidebar({ collapsed, mobile, children, className, ...props }: SidebarProps) {
  const classes = ["sidebar", className, collapsed && "collapsed", mobile?.open && "mobile-open"];
  return <aside className={classes.filter(Boolean).join(" ")} inert={mobile ? !mobile.open : undefined}
    role={mobile ? "dialog" : undefined} aria-modal={mobile?.open || undefined} {...props}>
    {mobile && <div className="mobile-drawer-header">
      <div><strong>{mobile.title}</strong>{mobile.description && <span>{mobile.description}</span>}</div>
      <button className="mobile-drawer-close" type="button" onClick={mobile.onClose} aria-label={"关闭" + mobile.title}>
        <X size={19} />
      </button>
    </div>}
    {children}
  </aside>;
}

export function SidebarToggle({ collapsed, label, onClick }: { collapsed: boolean; label: string; onClick: () => void }) {
  const Icon = collapsed ? ChevronRight : ChevronLeft;
  return <button type="button" className={collapsed ? "sidebar-rail-button" : "sidebar-collapse-button"}
    onClick={onClick} aria-label={label} title={label}><Icon size={collapsed ? 18 : 16} /></button>;
}

export function SidebarRail({ label, onExpand, children }: { label: string; onExpand: () => void; children: ReactNode }) {
  return <div className="sidebar-rail">
    <SidebarToggle collapsed label={label} onClick={onExpand} />
    {children}
  </div>;
}
