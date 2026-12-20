"use client";

import { useEffect, useState } from "react";
import { useSession } from "./AuthGate";
import { aiSettingsAccess, type AiSettingsCapability } from "@/lib/ai-settings-form";
import { Info, RefreshCw } from "lucide-react";
import "@/app/feature-availability.css";

interface Props {
  title: string;
  description: string;
  messages?: string[];
  checkFailed: boolean;
  dark?: boolean;
  aiSettings?: AiSettingsCapability;
  busy?: boolean;
  onCheck: () => void;
}

const readable = (message: string) => message
  .replaceAll("CHAT_API_KEY", "模型访问密钥")
  .replaceAll("CHAT_API_URL", "模型服务地址")
  .replaceAll("CHAT_MODEL", "模型名称");

export function AiSettingsAction({ aiSettings, className }: Pick<Props, "aiSettings"> & { className?: string }) {
  const { hosted } = useSession();
  const [local, setLocal] = useState<boolean | undefined>();
  useEffect(() => {
    if (hosted || !window.studyLogDesktop) return;
    let active = true;
    void window.studyLogDesktop.context().then(context => { if (active) setLocal(context.mode === "local"); })
      .catch(() => { if (active) setLocal(false); });
    return () => { active = false; };
  }, [hosted]);
  if (hosted || (typeof window !== "undefined" && window.studyLogDesktop && local === undefined)) return null;
  const access = local ? "edit" : aiSettingsAccess(aiSettings);
  if (!access) return null;
  const label = access === "edit" ? "设置 AI 服务" : "查看 AI 服务";
  return <button type="button" className={className} onClick={() => window.dispatchEvent(
    new CustomEvent("study-log:settings", { detail: "feature", cancelable: true }))}>{label}</button>;
}

export function FeatureAvailability({ title, description, messages = [], checkFailed, dark = false, aiSettings, busy = false, onCheck }: Props) {
  const retry = <button type="button" disabled={busy} onClick={onCheck}><RefreshCw size={13} aria-hidden="true" />{busy ? "检查中…" : "重新检查"}</button>;
  if (checkFailed) return <aside className="feature-availability">
    <Info size={16} aria-hidden="true" />
    <div className="feature-availability-body feature-availability-retry">
      <strong>暂时无法检查 AI 服务</strong>
      {retry}
    </div>
  </aside>;
  return <aside className={`feature-availability${dark ? " on-dark" : ""}`} aria-label={title}>
    <Info size={16} aria-hidden="true" />
    <div className="feature-availability-body">
      <strong>{title}</strong><p>{description}</p>
      <AiSettingsAction aiSettings={aiSettings} />
      <details>
        <summary>检查说明</summary>
        <div className="feature-availability-details">
          {messages.length > 0 && <ul>{[...new Set(messages.filter(Boolean).map(readable))].map(message => <li key={message}>{message}</li>)}</ul>}
          {retry}
        </div>
      </details>
    </div>
  </aside>;
}
