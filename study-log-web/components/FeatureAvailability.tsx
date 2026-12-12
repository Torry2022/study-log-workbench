"use client";

import { ChevronDown, Info, RefreshCw } from "lucide-react";
import "@/app/feature-availability.css";

interface Props {
  title: string;
  description: string;
  messages?: string[];
  dark?: boolean;
  compact?: boolean;
  busy?: boolean;
  onCheck: () => void;
}

const readable = (message: string) => message
  .replaceAll("CHAT_API_KEY", "模型访问密钥")
  .replaceAll("CHAT_API_URL", "模型服务地址")
  .replaceAll("CHAT_MODEL", "模型名称");

export function FeatureAvailability({ title, description, messages = [], dark = false, compact = false, busy = false, onCheck }: Props) {
  const settings = <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("study-log:settings", { detail: "feature", cancelable: true }))}>打开 AI 设置</button>;
  return <aside className={`feature-availability${dark ? " on-dark" : ""}${compact ? " compact" : ""}`} aria-label={title}>
    <Info size={16} aria-hidden="true" />
    <div className="feature-availability-body">
      {!compact && <><strong>{title}</strong><p>{description}</p>{settings}</>}
      <details>
        <summary>{compact && <strong>{title}</strong>}<span>检查说明</span>{compact && <ChevronDown size={14} aria-hidden="true" />}</summary>
        <div className="feature-availability-details">
          <p>{compact ? description : "保存 AI 设置后会自动检查服务状态。"}</p>
          {messages.length > 0 && <ul>{[...new Set(messages.filter(Boolean).map(readable))].map(message => <li key={message}>{message}</li>)}</ul>}
          {compact && settings}
          <button type="button" disabled={busy} onClick={onCheck}><RefreshCw size={13} aria-hidden="true" />{busy ? "检查中…" : "重新检查"}</button>
        </div>
      </details>
    </div>
  </aside>;
}
