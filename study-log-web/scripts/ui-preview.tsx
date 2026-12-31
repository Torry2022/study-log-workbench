import { useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { Info, Monitor, RefreshCw } from "lucide-react";
import {
  AppFeedback, Button, ConfirmDialog, DiagnosticsExport, Dialog, HighlightComparison, IconButton, InlineStatus, LinkPicker, Meter, PasswordInput, Popover,
  QuickSettingsSheet, SettingsWindow, StatusMark, ThemeOptions, ThemeMenu, WorkspaceState, useFeedback, useMobileViewport, useTheme,
  type DialogHandle,
} from "@study-log/ui";
import "@study-log/ui/styles/ui.css";
import "./ui-preview.css";

const sections = [
  { id: "appearance", label: "外观", Icon: Monitor },
  { id: "about", label: "关于", Icon: Info },
] as const;
const windows = { compact: "小型表单", form: "表单", detail: "详情", reading: "阅读", picker: "选择器", work: "工作窗口" } as const;
type Surface = keyof typeof windows | "settings" | "sheet" | "about" | "help" | "comparison" | "links";
const original = ("核对" + "没有空格的长段落".repeat(14) + "\n").repeat(32);
const searchLinks = async () => ({ results: [
  { kind: "heading" as const, date: "2026-03-23", heading: "检索练习", preview: "正文中的检索结果。", context: "展开前文。正文中的检索结果。查看后文。", targetVersion: "one" },
  { kind: "heading" as const, date: "2026-03-23", heading: "同名", preview: "另一小节", ambiguous: true, targetVersion: "one" },
] });
const records = async () => JSON.stringify({ records: [{}] });
const clear = async () => {};

function Preview() {
  useMobileViewport(true);
  const { preference: theme, theme: resolved, chooseTheme: changeTheme } = useTheme("preview-theme");
  const [feedback, notify] = useFeedback();
  const [warning, warn] = useState(false);
  const [confirm, ask] = useState(false);
  const [loading, load] = useState(false);
  const [failed, fail] = useState(false);
  const [surface, open] = useState<Surface | null>(null);
  const [page, select] = useState<"menu" | "appearance" | "about" | "diagnostics">("menu");
  const [dirty, change] = useState(false);
  const dialog = useRef<DialogHandle>(null);
  const dismiss = () => notify(null);
  const done = () => notify({ tone: "success", message: "设置已保存" });
  const close = () => { change(false); open(null); };
  const returnToSheet = () => open("sheet");
  const selected = page === "about" || page === "diagnostics" ? "about" : "appearance";
  return <main>
    <h1>工作台组件</h1>
    <section>
      <h2>操作与反馈</h2>
      <div className="preview-actions">
        <Button variant="primary" onClick={done}>保存</Button>
        <Button onClick={() => warn(!warning)}>切换提示</Button>
        <Button variant="danger" onClick={() => ask(true)}>丢弃修改</Button>
        <Button variant="ghost" onClick={() => notify({ tone: "error", message: "保存失败，请检查网络连接", action: { label: "重试", onClick: done } })}>模拟失败</Button>
        <Button disabled>已保存</Button>
        <Button busy>正在保存</Button>
        <IconButton icon={RefreshCw} label="刷新" onClick={done} />
      </div>
      <InlineStatus show={warning}><div role="alert" className="preview-alert">无法连接到工作台。当前修改还没有保存，请检查网络连接后重试。</div></InlineStatus>
      <div className="preview-actions">
        <Button onClick={() => { fail(false); load(!loading); }}>切换加载状态</Button>
        <Button onClick={() => fail(true)}>加载失败</Button>
      </div>
      {failed ? <WorkspaceState layout="compact" kind="error" title="加载失败" actions={<Button onClick={() => fail(false)}>重新加载</Button>} />
        : <WorkspaceState layout="compact" kind={loading ? "loading" : "empty"} title={loading ? "正在加载" : "没有符合条件的记录"} />}
    </section>
    <section>
      <div className="preview-title"><h2>主题与表单</h2><ThemeMenu theme={resolved} preference={theme} onTheme={changeTheme} /></div>
      <ThemeOptions theme={theme} onTheme={changeTheme} />
      <div className="preview-actions">
        <label><input type="checkbox" /> 保留记录</label>
        <label><input role="switch" type="checkbox" /> 自动保存</label>
        <select aria-label="排序"><option>最新优先</option><option>最早优先</option></select>
        <StatusMark>已连接</StatusMark>
      </div>
      <Meter label="已完成 40%，处理中 20%" value={40} pending={20} limit={100} />
    </section>
    <section>
      <h2>窗口与导航</h2>
      <div className="preview-actions">
        {(Object.keys(windows) as (keyof typeof windows)[]).map(key =>
          <Button key={key} onClick={() => open(key)}>{windows[key]}</Button>)}
        <Button onClick={() => { select("menu"); open("settings"); }}>设置</Button>
        <Button onClick={returnToSheet}>快捷面板</Button>
        <Button onClick={() => open("comparison")}>重点标注</Button>
        <Button onClick={() => open("links")}>内部链接</Button>
      </div>
    </section>
    {surface === "links" ? <LinkPicker initialAlias="检索" search={searchLinks} verify={async () => true} onClose={close}
      format={(target, alias) => (target.heading || target.date) + "显示为" + alias}
      onInsert={message => { close(); notify({ tone: "success", message }); }} />
    : surface === "sheet" ? <QuickSettingsSheet theme={theme} onTheme={changeTheme} onClose={close}
      onHelp={() => open("help")} onAbout={() => { select("about"); open("about"); }} onLogout={() => ask(true)} />
    : surface === "settings" || surface === "about" ?
      <SettingsWindow page={page} selected={selected} sections={sections} onSelect={select}
        quick={surface === "about"} onClose={surface === "about" ? returnToSheet : close}
        onBack={page === "menu" ? undefined : () => page === "diagnostics" ? select("about") : surface === "about" ? returnToSheet() : select("menu")}>
        {page === "diagnostics" ? <section className="settings-diagnostic-content"><h3>诊断日志</h3><DiagnosticsExport read={records} clear={clear} /></section>
          : selected === "appearance" ? <section><h3>外观</h3><ThemeOptions theme={theme} onTheme={changeTheme} /></section>
          : <section><h3>关于</h3><Button onClick={() => select("diagnostics")}>诊断日志</Button></section>}
      </SettingsWindow>
    : surface === "comparison" ? <Dialog kind="work" title="重点标注" onClose={close}>
        <HighlightComparison original={original} highlighted={original.replaceAll("核对", "**核对**")} labels={["原文", "标注后"]} />
      </Dialog>
    : surface === "help" ? <Dialog kind="reading" title="使用帮助" onClose={returnToSheet}>
        <div className="ui-dialog-content">关闭后返回快捷面板。</div>
      </Dialog>
    : surface && <Dialog kind={surface} ref={dialog} title={windows[surface]} onClose={close}
        beforeClose={() => { if (dirty) ask(true); return !dirty; }}>
        <div className="ui-dialog-content">
          {surface === "detail" && <Popover icon={Info} label="更多操作" group="详情操作" panelClass="theme-popover">
            {done => <button type="button" onClick={done}>查看说明</button>}
          </Popover>}
          {surface === "form" || surface === "compact" ? <>
            <label htmlFor="entry">密码</label>
            <PasswordInput id="entry" autoComplete="off" onChange={e => change(Boolean(e.target.value))} />
          </> : Array.from({ length: 24 }, (_, i) => <p key={i}>测试长文本的自动换行与滚动。{"longtext".repeat(16)}</p>)}
        </div>
        <footer className="ui-dialog-actions"><Button variant="primary" onClick={() => dialog.current?.exit()}>完成</Button></footer>
      </Dialog>}
    <ConfirmDialog open={confirm} title="丢弃未保存的修改？" message="丢弃后将无法恢复这次修改。" confirmLabel="丢弃" tone="danger"
      onConfirm={() => { ask(false); dialog.current?.exit(); }} onCancel={() => ask(false)} />
    <AppFeedback feedback={feedback} onDismiss={dismiss} />
  </main>;
}

createRoot(document.getElementById("preview")!).render(<Preview />);
