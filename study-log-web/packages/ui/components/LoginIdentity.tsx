import type { ReactNode } from "react";
import { ThemeLogo } from "./WorkspaceHeader";

function LoginKnowledgeTexture() {
  return (
    <span className="login-knowledge-texture" aria-hidden="true">
      <span className="login-knowledge-belt login-knowledge-belt-falling" />
      <span className="login-knowledge-belt login-knowledge-belt-rising" />
      <span className="login-knowledge-details" />
      <span className="login-knowledge-nodes" />
      <span className="login-knowledge-marker login-knowledge-marker-falling" />
      <span className="login-knowledge-marker login-knowledge-marker-rising" />
    </span>
  );
}

export function LoginIdentity({ children, className, basePath }: { basePath?: string; children?: ReactNode; className?: string }) {
  return <section className="login-identity">
    <LoginKnowledgeTexture />
    <div className="login-brand-row">
      <ThemeLogo basePath={basePath} className="brand-mark login-brand-mark" />
      <span>学习日志</span>
    </div>
    <div className={["login-statement", className].filter(Boolean).join(" ")}>
      {children ?? <h1 id="login-title">学习日志<br />工作台</h1>}
      <div className="login-statement-copy"><p>记录每天的技术学习<br />让日志易于检索、关联与回顾</p></div>
    </div>
  </section>;
}
