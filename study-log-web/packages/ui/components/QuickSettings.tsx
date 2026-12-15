"use client";

import { Sheet } from "./Dialog";
import type { ReactNode } from "react";
import { ChevronRight, CircleHelp, Info, LogOut, Monitor, Moon, Sun, X, type LucideIcon } from "lucide-react";

export const themes = [
  { value: "system", label: "跟随系统", Icon: Monitor },
  { value: "light", label: "日间", Icon: Sun },
  { value: "dark", label: "夜间", Icon: Moon },
] as const;

export type ThemePreference = typeof themes[number]["value"];

export function QuickSettingsLink({ icon: Icon, label, onClick }: {
  icon: LucideIcon;
  label: string;
  onClick: () => void;
}) {
  return <button type="button" className="mobile-account-option" onClick={onClick}>
    <Icon size={18} />{label}<ChevronRight size={15} />
  </button>;
}

type QuickSettingsProps = {
  theme: ThemePreference;
  onTheme: (value: ThemePreference) => void;
  onClose: () => void;
  onHelp: () => void;
  onAbout: () => void;
  onLogout: () => void;
  children?: ReactNode;
};

export function ThemeOptions({ theme, onTheme }: Pick<QuickSettingsProps, "theme" | "onTheme">) {
  return <div className="settings-theme" role="group" aria-label="主题模式">
    {themes.map(({ value, label, Icon }) => <button type="button" key={value} className="button secondary"
      aria-pressed={theme === value} onClick={() => onTheme(value)}><Icon size={16} />{label}</button>)}
  </div>;
}

export function QuickSettingsSheet({ onClose, ...props }: QuickSettingsProps) {
  return <Sheet title="应用设置" onClose={onClose} className="mobile-account-sheet">
    {close => <QuickSettings {...props} onClose={close} />}
  </Sheet>;
}

export function QuickSettings({ theme, onTheme, onClose, onHelp, onAbout, onLogout, children }: QuickSettingsProps) {
  return <>
    <div className="mobile-sheet-header">
      <strong>应用设置</strong>
      <button type="button" onClick={onClose} aria-label="关闭应用设置"><X size={18} /></button>
    </div>
    <div className="mobile-account-body">
      <div className="mobile-theme-options motion-segmented" role="group" aria-label="主题模式"
        data-selected-index={themes.findIndex(item => item.value === theme)}>
        {themes.map(({ value, label, Icon }) =>
          <button key={value} type="button" aria-pressed={theme === value} onClick={() => onTheme(value)}>
            <Icon size={16} />{label}
          </button>)}
      </div>
      {children && <div className="mobile-account-actions">{children}</div>}
      <QuickSettingsLink icon={CircleHelp} label="使用帮助" onClick={onHelp} />
      <QuickSettingsLink icon={Info} label="关于" onClick={onAbout} />
      <div className="mobile-account-exit">
        <button className="mobile-logout" type="button" onClick={onLogout}><LogOut size={18} />退出登录</button>
      </div>
    </div>
  </>;
}
