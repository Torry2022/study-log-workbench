"use client";

import { InlineStatus } from "@/components/InlineStatus";
import { useId } from "react";
import { RotateCw } from "lucide-react";
import type { PlatformModelController } from "@/hooks/use-platform-model";
import "@/app/platform-model.css";

export function PlatformModelPicker({ model, disabled = false }: { model: PlatformModelController; disabled?: boolean }) {
  const id = useId(); if (!model.hosted) return null;
  return <div className="platform-model-picker">
    <label htmlFor={id}>模型</label>
    <div className="platform-model-controls"><select id={id} aria-label="模型" value={model.selected} disabled={disabled || model.loading || !model.models.length}
      onChange={event => model.select(event.target.value)}>
      {model.models.length ? model.models.map(item => <option key={item.id} value={item.id}>{item.name}</option>) : <option value="">{model.loading ? "正在读取" : "暂无可用模型"}</option>}
    </select><button type="button" className="mini-button" disabled={disabled || model.loading} aria-label="刷新模型与额度" onClick={() => void model.refresh()}><RotateCw size={15} /></button></div>
    {model.remaining !== null && <small>本月可用 {new Intl.NumberFormat("zh-CN", { style: "currency", currency: "CNY", minimumFractionDigits: 2, maximumFractionDigits: 6 }).format(model.remaining / 1e6)}</small>}
    <InlineStatus show={Boolean(model.issue)}><p className="status-line warning" role="status">{model.issue}</p></InlineStatus>
  </div>;
}
