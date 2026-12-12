"use client";

import { formatPlatformCredit } from "@/lib/platform-credit";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronLeft, ChevronRight, FileText, MessageSquareText, Search, X } from "lucide-react";
import { lockBodyScroll, useDialogExit } from "@/hooks/use-dialog-exit";
import { requestJson } from "@/lib/client-http";
import { WelcomeJournalPreview } from "./WelcomeJournalPreview";
import "@/app/help.css";
import "@/app/getting-started.css";

const steps = [
  { label: "找到记录", Icon: CalendarDays, title: "先从一篇日志开始", description: "工作空间里已经准备好一篇使用示例。日期导航帮你找到每天的记录，顶部搜索可以查找标题和正文。" },
  { label: "写下所学", Icon: FileText, title: "把今天学到的留下来", description: "选择日期，在源码中编辑 Markdown，或边写边看分屏预览。点击保存后，修改前的内容会留在日志历史版本中。" },
  { label: "检索与回顾", Icon: MessageSquareText, title: "让记录在需要时派上用场", description: "用搜索找回记过的内容，也可以向自己的日志提问。回答中的来源能够带你回到原文，继续阅读和核对。" }
];

type ModelAccess = { models: Array<{ id: string; name: string }>; remainingMicroCny: number };
export function GettingStartedDialog({ onClose, onStart, onQuestion }: { onClose: () => void; onStart: () => void; onQuestion: () => void }) {
  const [step, setStep] = useState(0), [attempt, setAttempt] = useState(0);
  const [access, setAccess] = useState<ModelAccess | null>(null), [error, setError] = useState(false);
  const content = useRef<HTMLDivElement>(null);
  const { backdropRef, requestExit } = useDialogExit(close);
  function close() { requestExit(onClose); }
  useEffect(() => lockBodyScroll(), []);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [step]);
  useEffect(() => {
    if (step !== 2) return;
    const controller = new AbortController(); setError(false); setAccess(null);
    requestJson<ModelAccess>("/api/rag/models", { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setAccess(value);
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [step, attempt]);
  const current = steps[step];
  const canAsk = access && access.models.length > 0 && access.remainingMicroCny > 0;
  return createPortal(<div ref={backdropRef} className="help-dialog-backdrop" onClick={close}>
    <section className="help-dialog getting-started-dialog" role="dialog" aria-modal="true" aria-labelledby="getting-started-title" onClick={event => event.stopPropagation()}>
      <header className="help-dialog-header"><div><span className="help-dialog-icon"><FileText size={20} /></span><h2 id="getting-started-title">开始使用</h2></div><button type="button" aria-label="关闭引导" onClick={close}><X size={18} /></button></header>
      <nav className="getting-started-steps" aria-label="使用引导步骤">{steps.map(({ label, Icon }, index) => <button key={label} type="button" aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)}><span>{index < step ? <Check size={16} /> : <Icon size={16} />}</span>{label}</button>)}</nav>
      <div ref={content} className="getting-started-content">
        <div key={step} className="getting-started-page"><h3>{current.title}</h3><p>{current.description}</p>
          {step === 0 && <WelcomeJournalPreview />}
          {step === 1 && <div className="getting-started-editor" aria-label="源码与预览示例"><div><span>源码</span><pre>{"### 今天学到的内容\n\n用自己的话记下理解，\n留下尝试过的方法和结果。"}</pre></div><div><span>预览</span><h4>今天学到的内容</h4><p>用自己的话记下理解，留下尝试过的方法和结果。</p></div></div>}
          {step === 2 && <><div className="getting-started-search"><Search size={18} /><span>查找某个概念、一次实践或一段经历</span></div><div className="getting-started-model" aria-live="polite"><MessageSquareText size={22} /><div>
            {error ? <><strong>模型信息暂时无法读取</strong><p>你可以先记录和搜索，稍后再检查问答。</p><button className="button secondary" type="button" onClick={() => setAttempt(value => value + 1)}>重试读取</button></> : !access ? <strong>正在读取可用模型与额度…</strong> : !access.models.length ? <><strong>问答模型待分配</strong><p>维护者分配模型和额度后，就能向自己的记录提问。现在可以开始记录和搜索。</p></> : <><strong>{access.models.map(model => model.name).join("、")}</strong><p>本月可用额度：{formatPlatformCredit(access.remainingMicroCny)}</p>{canAsk ? <button className="button secondary" type="button" onClick={() => requestExit(onQuestion)}>进入问答<ChevronRight size={16} /></button> : <p>可以先记录，获得额度后再提问。</p>}</>}
          </div></div></>}
        </div>
      </div>
      <footer className="getting-started-footer"><button className="getting-started-skip" type="button" onClick={close}>稍后再看</button><div>{step > 0 && <button className="button secondary" type="button" onClick={() => setStep(value => value - 1)}><ChevronLeft size={16} />上一步</button>}{step < 2 ? <button className="button primary" type="button" onClick={() => setStep(value => value + 1)}>下一步<ChevronRight size={16} /></button> : <button className="button primary" type="button" onClick={() => requestExit(onStart)}>开始记录<ChevronRight size={16} /></button>}</div></footer>
    </section>
  </div>, document.body);
}
