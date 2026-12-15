"use client";

import { useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { Eye, EyeOff, LoaderCircle, type LucideIcon } from "lucide-react";

type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: "primary" | "secondary" | "danger" | "ghost" | "icon-only";
  busy?: boolean;
};

export function Button({ variant = "secondary", type = "button", busy, disabled, className, children, ...props }: ButtonProps) {
  return <button {...props} type={type} disabled={disabled || busy} aria-busy={busy || undefined}
    className={["button", variant, className].filter(Boolean).join(" ")}>
    {busy && <LoaderCircle aria-hidden size={16} className="ui-spin" />}{children}
  </button>;
}

export function IconButton({ icon: Icon, label, children, ...props }: ButtonProps & { icon: LucideIcon; label: string }) {
  return <Button variant="icon-only" title={label} aria-label={label} {...props}>
    {!props.busy && <Icon aria-hidden size={17} />}{children}
  </Button>;
}

export function PasswordInput({ revealLabel = "密码", ...input }: Omit<ComponentPropsWithRef<"input">, "type"> & {
  revealLabel?: string;
}) {
  const [visible, setVisible] = useState(false);
  return <div className="login-password">
    <input {...input} type={visible ? "text" : "password"} />
    <button type="button" className="login-eye" disabled={input.disabled}
      aria-label={(visible ? "隐藏" : "显示") + revealLabel} aria-controls={input.id}
      onClick={() => setVisible(!visible)}>
      {visible ? <Eye size={19} /> : <EyeOff size={19} />}
    </button>
  </div>;
}

export function Segmented<T extends string | number>({ label, value, options, onChange, disabled }: {
  label: string; value: T; options: readonly (readonly [T, string])[];
  onChange: (value: T) => void; disabled?: boolean;
}) {
  return <div className="ui-segmented" role="group" aria-label={label}>
    {options.map(([key, text]) => <button type="button" key={key} aria-pressed={value === key}
      disabled={disabled} onClick={() => onChange(key)}>{text}</button>)}
  </div>;
}

export function StatusMark({ className, children }: { className?: string; children: ReactNode }) {
  return <span className={["signal", className].filter(Boolean).join(" ")}>{children}</span>;
}

export function Meter({ label, limit, value, pending = 0 }: { label: string; limit: number; value: number; pending?: number }) {
  if (limit <= 0) return null;
  const used = Math.max(0, Math.min(1, value / limit));
  const reserved = Math.max(0, Math.min(1 - used, pending / limit));
  return <div className="meter" role="img" aria-label={label}>
    <i style={{ width: used * 100 + "%" }} /><i style={{ width: reserved * 100 + "%" }} />
  </div>;
}
