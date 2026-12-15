"use client";

import { CircleHelp, LogOut, Menu, MoreHorizontal, Search, Settings } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";
import { Button, IconButton } from "./Controls";
import { Popover } from "./Popover";
import { themes, type ThemePreference } from "./QuickSettings";

export function ThemeLogo({ className = "brand-mark", basePath = "/study-log" }: { className?: string; basePath?: string }) {
  return <span className={`${className} theme-logo`.trim()} aria-hidden="true">
    <img className="theme-logo-light" src={basePath + "/app-logo-light.svg"} alt="" />
    <img className="theme-logo-dark" src={basePath + "/app-logo-dark.svg"} alt="" />
  </span>;
}

type ThemeProps = {
  theme: "light" | "dark";
  preference: ThemePreference;
  onTheme: (value: ThemePreference) => void;
  active?: boolean;
};

export function ThemeMenu({ theme, preference, onTheme, active }: ThemeProps) {
  const current = themes.find(item => item.value === preference) ?? themes[0];
  const mode = theme === "dark" ? "夜间" : "日间";
  return <Popover icon={current.Icon} active={active} label="切换主题模式" group="主题模式"
    title={preference === "system" ? `跟随系统（当前${mode}）` : mode + "模式"} className="theme-menu" panelClass="theme-popover">
    {close => themes.map(({ value, label, Icon }) => <button key={value} type="button"
      className={preference === value ? "active" : ""} aria-pressed={preference === value} onClick={() => { onTheme(value); close(); }}>
      <Icon size={15} />{value === "system" ? label : label + "模式"}{value === "system" && <small>{mode}</small>}
    </button>)}
  </Popover>;
}

type HeaderProps = ThemeProps & {
  basePath?: string;
  subtitle: string;
  className?: string;
  inert?: boolean;
  children?: ReactNode;
  search: ReactNode;
  onSettings: () => void;
  onHelp: () => void;
  onLogout: () => void;
  mobile: {
    title: string;
    label: string;
    expanded: boolean;
    onNavigate: () => void;
    onSearch?: () => void;
    onMore: () => void;
  };
};

export function WorkspaceHeader({ basePath, subtitle, className, inert, children, search, mobile, onSettings, onHelp,
  onLogout, ...theme }: HeaderProps) {
  return <header className={["topbar", className].filter(Boolean).join(" ")} inert={inert}>
    <div className="mobile-topbar">
      <button className="mobile-topbar-button" type="button" onClick={mobile.onNavigate}
        aria-label={mobile.label} aria-expanded={mobile.expanded}><Menu size={20} /></button>
      <div className="mobile-topbar-title"><strong>{mobile.title}</strong></div>
      <div className="mobile-topbar-actions">
        {mobile.onSearch && <button className="mobile-topbar-button" type="button" onClick={mobile.onSearch} aria-label="全局搜索">
          <Search size={19} />
        </button>}
        <button className="mobile-topbar-button" type="button" onClick={mobile.onMore} aria-label="更多设置">
          <MoreHorizontal size={20} />
        </button>
      </div>
    </div>
    <div className="brand">
      <ThemeLogo basePath={basePath} />
      <div><strong>学习日志工作台</strong><span>{subtitle}</span></div>
    </div>
    {search}
    <div className="topbar-actions">
      {children}
      <IconButton icon={Settings} label="打开设置" title="设置" onClick={onSettings} />
      <ThemeMenu {...theme} />
      <IconButton icon={CircleHelp} label="使用帮助" onClick={onHelp} />
      <Button variant="ghost" title="退出登录" onClick={onLogout}><LogOut size={16} />退出</Button>
    </div>
  </header>;
}

export function SearchForm({ children, className, onSubmit, ...props }: ComponentPropsWithRef<"form">) {
  return <form {...props} className={["search-form", className].filter(Boolean).join(" ")}
    onSubmit={onSubmit ?? (event => event.preventDefault())}>
    <Search size={16} aria-hidden="true" />
    {children}
  </form>;
}

export function PageToolbar({ ref, toolbarRef, className, pending, filters, children }: {
  ref?: ComponentPropsWithRef<"div">["ref"];
  toolbarRef?: ComponentPropsWithRef<"div">["ref"];
  className?: string;
  pending?: boolean;
  filters?: ReactNode;
  children: ReactNode;
}) {
  return <div ref={ref} className={pending ? "reader-toolbar-container pending" : "reader-toolbar-container"}>
    <div ref={toolbarRef} className={["reader-toolbar", className].filter(Boolean).join(" ")}>
      {children}
      {filters && <div className="page-filters">{filters}</div>}
    </div>
  </div>;
}
