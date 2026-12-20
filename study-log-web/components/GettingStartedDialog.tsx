"use client";

import { formatPlatformCredit, creditIssue } from "@/lib/platform-credit";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronLeft, ChevronRight, FileText, MessageSquareText, Search } from "lucide-react";
import { Dialog, useCompactLayout, type DialogHandle } from "@study-log/ui";
import { usePlatformModel } from "@/hooks/use-platform-model";
import { WelcomeJournalPreview } from "./WelcomeJournalPreview";
import "@/app/getting-started.css";

const steps = [
  { label: "找到记录", Icon: CalendarDays, title: "先从一篇日志开始" },
  { label: "写下所学", Icon: FileText, title: "编辑和保存日志" },
  { label: "检索与回顾", Icon: MessageSquareText, title: "查找以前的记录" }
];

const example = { title: "阅读笔记", body: "先列提纲，再写正文。" };

export function GettingStartedDialog({ onClose, onStart, onQuestion }: { onClose: () => void; onStart: () => void; onQuestion: () => void }) {
  const compact = useCompactLayout();
  const [step, setStep] = useState(0);
  const { models, remaining, loading, refresh, error } = usePlatformModel(step === 2);
  const content = useRef<HTMLDivElement>(null);
  const dialog = useRef<DialogHandle>(null);
  useEffect(() => { if (content.current) content.current.scrollTop = 0; }, [step]);
  const current = steps[step];
  const checking = loading || (remaining === null && !error);
  const available = remaining === null ? [] : models.filter(model => !creditIssue(model, remaining));
  const canAsk = available.length > 0;
  return createPortal(<Dialog ref={dialog} kind="reading" title="开始使用" icon={FileText} className="getting-started-dialog"
    closeLabel="关闭引导" onClose={onClose}>
      <nav className="getting-started-steps" aria-label="使用引导步骤">{steps.map(({ label, Icon }, index) => <button key={label} type="button" aria-current={step === index ? "step" : undefined} onClick={() => setStep(index)}><span>{index < step ? <Check size={16} /> : <Icon size={16} />}</span>{label}</button>)}</nav>
      <div ref={content} className="getting-started-content">
        <div key={step} className="getting-started-page">
          <h3>{current.title}</h3>
          {step === 0 && <>
            <p>{compact ? "点左上角的菜单，按月份和日期打开日志。" : "在左侧选择月份和日期，打开当天的日志。"}新账号的第一篇日志是使用示例，可以直接修改。</p>
            <WelcomeJournalPreview />
          </>}
          {step === 1 && <>
            <p>{compact
              ? "点日期旁的铅笔图标开始编辑，写完后点保存图标。切回浏览模式就能看到排版效果。"
              : "切到“源码”输入文字，写完后点“保存”。选择“分屏”可以边写边看排版效果。"}</p>
            <div className="getting-started-editor" aria-label="源码与预览示例">
              <div><span>源码</span><pre>{"### " + example.title + "\n\n" + example.body}</pre></div>
              <div><span>浏览</span><h4>{example.title}</h4><p>{example.body}</p></div>
            </div>
          </>}
          {step === 2 && <>
            <div className="getting-started-feature"><Search size={20} /><div>
              <strong>搜索日志</strong>
              <p>{compact ? "点顶部的放大镜，输入关键词。" : "在顶部搜索框输入关键词。"}选择一条结果，直接跳到原文中的对应位置。</p>
            </div></div>
            <div className="getting-started-feature" aria-live="polite"><MessageSquareText size={20} /><div>
              <strong>日志问答</strong>
              {remaining === null
                ? <p>{checking ? "正在读取可用模型与额度…" : "模型信息暂时无法读取"}</p>
                : !models.length ? <>
                  <p>问答模型待分配</p><p>请联系管理员开通问答。记录和搜索不受影响。</p>
                </> : <>
                  <p>{canAsk ? "可以向自己的日志提问，点击回答中的来源可打开原文。" : remaining === 0 ? "本月额度不足，暂时无法提问。仍可记录和搜索。" : creditIssue(models[0], remaining) + "，仍可记录和搜索。"}</p>
                  {canAsk && <p>可用模型：{available.map(model => model.name).join("、")}</p>}
                  <p>本月可用额度：{formatPlatformCredit(remaining)}</p>
                </>}
              {canAsk ? <button className="button secondary" type="button" disabled={loading} onClick={() => dialog.current?.exit(onQuestion)}>进入问答<ChevronRight size={16} /></button>
                : !checking && <button className="button secondary" type="button" onClick={() => void refresh()}>{remaining === null ? "重试读取" : "刷新模型与额度"}</button>}
            </div></div>
          </>}
        </div>
      </div>
      <footer className="getting-started-footer"><button className="getting-started-skip" type="button" onClick={() => dialog.current?.exit()}>稍后再看</button><div>{step > 0 && <button className="button secondary" type="button" onClick={() => setStep(value => value - 1)}><ChevronLeft size={16} />上一步</button>}{step < 2 ? <button className="button primary" type="button" onClick={() => setStep(value => value + 1)}>下一步<ChevronRight size={16} /></button> : <button className="button primary" type="button" onClick={() => dialog.current?.exit(onStart)}>开始记录<ChevronRight size={16} /></button>}</div></footer>
  </Dialog>, document.body);
}
