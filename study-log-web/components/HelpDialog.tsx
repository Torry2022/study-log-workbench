"use client";

import { DiagnosticsPanel } from "./DiagnosticsPanel";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import { CircleHelp, X } from "lucide-react";
import { lockBodyScroll, useDialogExit } from "@/hooks/use-dialog-exit";
import "@/app/help.css";

const groups = [
  { title: "全局", items: [["Ctrl + Shift + F", "聚焦顶部搜索（常规工作区）"], ["Ctrl + G", "日志页按日期跳转（源码编辑时查找下一处匹配）"], ["Ctrl + Alt + N", "切到日志并聚焦新建日期"], ["Ctrl + Alt + Q", "新建问答"], ["Alt + ↑", "返回阅读区顶部（源码编辑器聚焦时上移行）"], ["Esc", "关闭当前浮层"]] },
  { title: "搜索与阅读", items: [["Enter", "执行搜索或打开选中候选"], ["↑ / ↓", "在搜索框选择候选"], ["Ctrl + S", "保存日志或正在编辑的随记"], ["← / ↑", "浏览模式打开上一篇（未在操作控件时）"], ["→ / ↓", "浏览模式打开下一篇（未在操作控件时）"]] },
  { title: "源码：常用编辑", items: [["Ctrl + Z", "撤销"], ["Ctrl + Y", "重做（macOS：Command + Shift + Z）"], ["Alt + ↑ / ↓", "上移或下移当前行、选中行"], ["Alt + Shift + ↑ / ↓", "向上或向下复制当前行、选中行"], ["Tab / Shift + Tab", "增加或减少行缩进"]] },
  { title: "源码：查找与选中", items: [["Ctrl + F", "查找与替换当前日志源码"], ["F3 / Shift + F3", "查找下一处或上一处匹配"], ["Ctrl + D", "选中当前词，再按追加下一处相同文本"]] },
  { title: "源码：Markdown 排版", items: [["Ctrl + B", "加粗或取消加粗"], ["Ctrl + I", "斜体或取消斜体"], ["Ctrl + K", "插入链接"], ["Ctrl + Shift + K", "插入内部链接"], ["Ctrl + `", "行内代码"], ["Ctrl + Alt + 3–6", "设为三级至六级标题"]] },
  { title: "知识问答", items: [["Enter", "发送问题"], ["Shift + Enter", "输入换行"]] }
];

export function HelpDialog({ onClose, fromQuickMenu = false, onOpenGuide, onServiceInformation }: { onClose: (restoreOrigin?: boolean) => void; fromQuickMenu?: boolean; onOpenGuide?: () => void; onServiceInformation?: () => void }) {
  const { backdropRef, requestExit } = useDialogExit(close);
  function close() { requestExit(onClose); }
  useEffect(() => lockBodyScroll(), []);
  return createPortal(<div ref={backdropRef} className="help-dialog-backdrop" data-quick-help={fromQuickMenu || undefined} onClick={close}>
    <section className="help-dialog workspace-help-dialog" data-quick-help={fromQuickMenu || undefined} role="dialog" aria-modal="true" aria-labelledby="help-dialog-title" onClick={event => event.stopPropagation()}>
      <header className="help-dialog-header"><div><span className="help-dialog-icon"><CircleHelp size={20} /></span><div><h2 id="help-dialog-title">使用帮助</h2></div></div><button type="button" aria-label="关闭帮助" onClick={close}><X size={18} /></button></header>
      <div className="help-dialog-content">
        {onOpenGuide && <section className="help-getting-started"><div><h3>第一次使用工作台？</h3><p>从日期导航、编辑保存到检索问答，重新看一遍操作引导。</p></div><button className="button secondary" type="button" onClick={() => requestExit(() => { onClose(false); onOpenGuide(); })}>开始使用引导</button>{onServiceInformation && <button className="button secondary" type="button" onClick={() => requestExit(() => { onClose(false); onServiceInformation(); })}>资料与 AI 服务</button>}</section>}
        <section><h3>常用操作</h3><div className="help-action-grid">
          <article><strong>记录与保存</strong><p>点击“今天”或选择日期新建日志，在源码中输入并保存。日期由系统维护，正文使用三级及以下标题，也可以只写普通段落。无需配置模型即可记录和搜索。</p></article>
          <article><strong>阅读与整理</strong><p>使用浏览、源码或分屏切换查看方式。鼠标三击普通正文可切到源码并延续阅读位置。大纲用于定位标题；已保存的三级标题可收藏、分组。{onOpenGuide ? "随记用于独立记录想法。" : "随记可以独立记录想法，也可以从材料中提取并审阅。"}</p></article>
          <article><strong>搜索与问答</strong><p>顶部搜索查找日志标题和正文，H3 按钮切换为只搜小节标题。左栏搜索筛选当前月份的日期。{onOpenGuide ? "在问答中选择获准的模型，按可用额度提问。回答中的来源条目可返回日志。" : "问答需要配置模型，来源条目可返回日志。"}</p></article>
          <article><strong>{onOpenGuide ? "历史与导出" : "历史与备份"}</strong><p>{onOpenGuide ? "“日志历史版本”可以找回某一天之前保存的内容。导出用于取回已保存的记录和附件，服务器备份由服务维护者管理。" : "“日志历史版本”找回某一天之前保存的内容。完整备份另行保存全部学习记录、附件和配置，两者不能互相替代。本地与服务器上的记录不会自动同步。"}</p></article>
        </div></section>
        <section><h3>内部链接</h3><p>在源码区选中文字，使用“编辑 → 内部链接”或 Ctrl + Shift + K，选择目标日志或小节。打开链接后，可用“返回”回到原位置。</p></section>
        <section className="help-shortcuts"><h3>快捷键</h3><p>macOS 使用 Command 代替 Ctrl、Option 代替 Alt，另有标注的除外。源码快捷键仅在编辑器聚焦时生效，包含常用的 CodeMirror 原生操作；同一键位在搜索框、问答输入框等区域按当前控件处理。</p><div className="help-shortcut-grid">{groups.map(group => <section key={group.title}><h4>{group.title}</h4><dl>{group.items.map(([keys, action]) => <div key={keys}><dt><kbd>{keys}</kbd></dt><dd>{action}</dd></div>)}</dl></section>)}</div></section>
        <DiagnosticsPanel />
      </div>
    </section>
  </div>, document.body);
}
