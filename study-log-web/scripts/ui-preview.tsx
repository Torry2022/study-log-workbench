import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AppFeedback, ConfirmDialog, InlineStatus, QuickSettings, WorkspaceState, useFeedback } from "@study-log/ui";
import "@study-log/ui/styles/ui.css";
import "./ui-preview.css";

function Preview() {
  const [theme, setTheme] = useState<"system" | "light" | "dark">("system");
  const [feedback, notify] = useFeedback();
  const [warning, warn] = useState(false);
  const [confirm, ask] = useState(false);
  const [loading, load] = useState(false);
  function changeTheme(next: typeof theme) {
    setTheme(next);
    document.documentElement.dataset.theme = next === "system" ? matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" : next;
  }
  const dismiss = () => notify(null);
  const close = () => ask(false);
  const done = () => notify({ tone: "success", message: "设置已保存" });
  return <main>
    <h1>工作台组件</h1>
    <section>
      <h2>操作与反馈</h2>
      <div className="preview-actions">
        <button className="button primary" onClick={done}>保存</button>
        <button className="button secondary" onClick={() => warn(!warning)}>切换提示</button>
        <button className="button danger" onClick={() => ask(true)}>丢弃修改</button>
        <button className="button ghost" onClick={() => notify({ tone: "error", message: "保存失败，请检查网络连接", action: { label: "重试", onClick: done } })}>模拟失败</button>
        <button className="button secondary" disabled>已保存</button>
      </div>
      <InlineStatus show={warning}><div role="alert" className="preview-alert">无法连接到工作台。当前修改还没有保存，请检查网络连接后重试。</div></InlineStatus>
      <div className="preview-actions"><button className="button secondary" onClick={() => load(!loading)}>切换加载状态</button></div>
      <WorkspaceState layout="compact" kind={loading ? "loading" : "empty"} title={loading ? "正在加载" : "没有符合条件的记录"} />
    </section>
    <section className="mobile-account-sheet">
      <QuickSettings theme={theme} onTheme={changeTheme} onClose={dismiss} onHelp={done} onAbout={done} onLogout={() => ask(true)} />
    </section>
    <ConfirmDialog open={confirm} title="丢弃未保存的修改？" message="丢弃后将无法恢复这次修改。" confirmLabel="丢弃" tone="danger" onConfirm={close} onCancel={close} />
    <AppFeedback feedback={feedback} onDismiss={dismiss} />
  </main>;
}

createRoot(document.getElementById("preview")!).render(<Preview />);
