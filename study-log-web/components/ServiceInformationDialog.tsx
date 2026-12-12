"use client";
import { diagnosticFetch } from "@/lib/diagnostics";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FileText, Server, Sparkles, X } from "lucide-react";
import { lockBodyScroll, useDialogExit } from "@/hooks/use-dialog-exit";
import { withBasePath } from "@/lib/base-path";
import "@/app/help.css";
import "@/app/getting-started.css";

export function ServiceInformationDialog({ onClose }: { onClose: () => void }) {
  const [providers, setProviders] = useState<string[] | null>(null);
  const [error, setError] = useState(false), [attempt, setAttempt] = useState(0);
  const { backdropRef, requestExit } = useDialogExit(close);
  function close() { requestExit(onClose); }
  useEffect(() => lockBodyScroll(), []);
  useEffect(() => {
    const controller = new AbortController(); setError(false);
    diagnosticFetch(withBasePath("/api/auth/service"), { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error();
      const value = await response.json();
      if (!Array.isArray(value.modelProviders) || value.modelProviders.some((name: unknown) => typeof name !== "string")) throw new Error();
      if (!controller.signal.aborted) setProviders(value.modelProviders);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [attempt]);
  return createPortal(<div ref={backdropRef} className="help-dialog-backdrop" onClick={close}>
    <section className="help-dialog service-information-dialog" role="dialog" aria-modal="true" aria-labelledby="service-information-title" onClick={event => event.stopPropagation()}>
      <header className="help-dialog-header"><div><span className="help-dialog-icon"><FileText size={20} /></span><h2 id="service-information-title">资料与 AI 服务</h2></div><button type="button" aria-label="关闭服务说明" onClick={close}><X size={18} /></button></header>
      <div className="help-dialog-content service-information-content">
        <section><FileText size={20} /><div><h3>自己的工作空间</h3><p>日志、随记、附件和问答按账号分别保存。在设置的「学习记录」中，可分别导出日志和随记，包含引用的附件。问答和历史版本不会一同导出。</p></div></section>
        <section><Server size={20} /><div><h3>记录托管在服务器上</h3><p>保存、搜索和建立检索索引在工作台服务器完成。维护者具备访问托管资料和备份的主机权限，日常管理页用于处理账号、模型额度和运行状态。</p></div></section>
        <section><Sparkles size={20} /><div><h3>使用 AI 时发送相关内容</h3><p>生成日志会发送学习材料、补充要求和部分已有日志；标注使用当前正文，随记提取使用所选材料，分类使用待分类标签和标题。问答按需发送问题、对话前文和检索到的日志片段。可用模型和额度由维护者分配。</p>
          <div className="service-provider-status" aria-live="polite">{error ? <><span>供应商信息暂时无法读取</span><button className="button secondary" type="button" onClick={() => setAttempt(value => value + 1)}>重试</button></> : providers === null ? "正在读取供应商信息…" : providers.length ? <><span>当前模型供应商</span><strong>{providers.join("、")}</strong></> : "可用模型由维护者分配"}</div>
        </div></section>
      </div>
    </section>
  </div>, document.body);
}
