"use client";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleAlert, Eye, EyeOff, RefreshCw } from "lucide-react";
import { withBasePath } from "@/lib/base-path";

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

function ThemeLogo({ className = "" }: { className?: string }) {
  return (
    <span className={`${className} theme-logo`.trim()} aria-hidden="true">
      <img className="theme-logo-light" src={withBasePath("/app-logo-light.svg")} alt="" />
      <img className="theme-logo-dark" src={withBasePath("/app-logo-dark.svg")} alt="" />
    </span>
  );
}


type LoginProps = { onAuthenticated: () => void; notice?: string; accounts?: boolean };

function subscribeToInvite(change: () => void) {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
}

export function LoginScreen(props: LoginProps) {
  const token = useSyncExternalStore(subscribeToInvite,
    () => props.accounts ? new URLSearchParams(window.location.hash.slice(1)).get("invite") : null, () => null);
  return <LoginForm key={token === null ? "login" : "invite:" + token} {...props} token={token} />;
}

function LoginForm({ onAuthenticated, notice = "", accounts = false, token }: LoginProps & { token: string | null }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [visible, setVisible] = useState(false);
  const [invitation, setInvitation] = useState<"checking" | "ready" | "expired" | "error">(token === null ? "ready" : "checking");
  useEffect(() => {
    if (token === null || invitation !== "checking") return;
    const controller = new AbortController();
    fetch(withBasePath("/api/auth/invite"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }), signal: controller.signal,
    }).then(response => {
      if (!controller.signal.aborted) setInvitation(response.status === 204 ? "ready" : response.status === 410 ? "expired" : "error");
    }).catch(() => { if (!controller.signal.aborted) setInvitation("error"); });
    return () => controller.abort();
  }, [token, invitation]);

  function returnToLogin() {
    history.replaceState(null, "", window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    if (busy || !password || invitation !== "ready") return;
    setBusy(true); setStatus("");
    try {
      const response = await fetch(withBasePath("/api/auth/login"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(accounts ? { username, password, token } : { password }) });
      if (token && response.status === 410) {
        setPassword("");
        setInvitation("expired");
        return;
      }
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "登录失败，请重试");
      if (token) history.replaceState(null, "", window.location.pathname + window.location.search);
      setPassword(""); onAuthenticated();
    } catch (error) { setStatus(error instanceof Error && !(error instanceof TypeError) ? error.message : "连接失败，请重试"); }
    finally { setBusy(false); }
  }
  const form = (
    <form onSubmit={handleLogin}>
      {accounts && <div className="login-field">
        <label htmlFor="username">账号</label>
        <input id="username" autoFocus={!token} required autoComplete="username" value={username} onChange={event => { setUsername(event.target.value); setStatus(""); }} />
      </div>}
      <div className="login-field">
        <label htmlFor="password">{token ? "设置密码（至少 12 个字符）" : accounts ? "密码" : "访问密码"}</label>
        <div className="login-password">
        <input
          id="password"
          type={visible ? "text" : "password"}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            if (status) setStatus("");
          }}
          minLength={token ? 12 : undefined}
          autoComplete={token ? "new-password" : "current-password"}
          aria-invalid={!accounts && Boolean(status)}
          autoFocus={!accounts}
        />
        <button type="button" className="login-eye" aria-label={visible ? "隐藏密码" : "显示密码"} onClick={() => setVisible(!visible)}>
          {visible ? <Eye size={19} /> : <EyeOff size={19} />}
        </button>
        </div>
      </div>

      <div className="login-message-slot" aria-live="polite">
        {status && (
          <p id="login-error" className="login-error" role="alert">
            <CircleAlert size={15} aria-hidden="true" />
            <span>{status}</span>
          </p>
        )}
      </div>

      <button className="button primary login-submit" type="submit" disabled={busy || !password || (accounts && !username.trim())}>
        {busy && <RefreshCw className="login-spinner" size={15} aria-hidden="true" />}
        <span>{busy ? (token ? "正在创建账号" : "正在登录") : token ? "创建账号" : "登录"}</span>
      </button>
    </form>
  );

  if (token !== null) {
    const ready = invitation === "ready";
    const title = ready ? "欢迎使用学习日志工作台"
      : invitation === "expired" ? "邀请已失效" : invitation === "error" ? "暂时无法验证邀请" : "正在验证邀请";
    return (
      <main className="invitation-screen" aria-labelledby="invitation-title">
        <LoginKnowledgeTexture />
        <div className="login-brand-row">
          <ThemeLogo className="brand-mark login-brand-mark" />
          <span>学习日志</span>
        </div>
        <div className={ready ? "invitation-content" : "invitation-status"}>
          <div className="invitation-welcome">
            <JournalIllustration />
            <h1 id="invitation-title" aria-live="polite">{title}</h1>
            {ready && <p>你已受邀创建自己的工作空间。<br />在这里记录学习、检索笔记、回顾进展。</p>}
            {invitation === "expired" && <p>请联系邀请人获取新的邀请链接</p>}
            {invitation === "error" && <button type="button" className="button primary" onClick={() => setInvitation("checking")}>重新验证</button>}
          </div>
          <div className="invitation-form login-access">
            {ready && <>
              <h2>设置登录信息</h2>
              {form}
            </>}
            <button type="button" disabled={busy} className="login-link" onClick={returnToLogin}>已有账号，返回登录</button>
          </div>
        </div>
      </main>
    );
  }

  return (<main className="login-screen" aria-labelledby="login-title">
        <section className="login-identity">
          <LoginKnowledgeTexture />
          <div className="login-brand-row">
            <ThemeLogo className="brand-mark login-brand-mark" />
            <span>学习日志</span>
          </div>

          <div className="login-statement">
            <h1 id="login-title">
              学习日志
              <br />
              工作台
            </h1>
            <div className="login-statement-copy">
              <p>
                记录每天的技术学习
                <br />
                让日志易于检索、关联与回顾
              </p>
            </div>
          </div>
        </section>

        <section className="login-access" aria-labelledby="login-form-title">
          <div className="login-access-inner">
            <header className="login-access-heading">
              <h2 id="login-form-title">登录</h2>
              {(notice || !accounts) && <p>{notice || "请输入访问密码"}</p>}
            </header>

            {form}
          </div>
          {!accounts && <footer className="login-footer">学习日志工作台自部署版</footer>}
        </section>
      </main>);
}

function JournalIllustration() {
  return (
    <svg className="invite-journal" viewBox="0 0 260 152" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="130" cy="131" rx="103" ry="6" fill="currentColor" stroke="none" opacity=".07" />
      <path d="M36 43Q86 29 130 53Q174 29 224 43L234 121Q184 110 135 132H125Q76 110 26 121Z" fill="var(--primary)" />
      <path d="M41 39Q91 29 130 51Q170 29 219 39L228 115Q180 105 130 127Q80 105 32 115Z" fill="var(--canvas)" />
      <path d="M47 31Q94 25 130 51Q167 25 213 31L222 109Q176 101 130 127Q84 101 38 109Z" fill="var(--canvas)" />
      <path d="M130 51V126M52 101Q87 99 119 115M141 115Q172 99 209 101" opacity=".28" />
      <g opacity=".48">
        <path d="M61 54Q90 53 112 67M60 66Q85 65 111 78M59 78Q76 77 92 83M148 66Q171 53 198 54M148 78Q174 65 200 66M148 90Q165 81 183 80" />
      </g>
      <path d="M178 34L181 69L188 61L196 66L192 31Z" fill="var(--primary)" />
      <g stroke="var(--primary)" strokeWidth="2.6"><path d="M130 27V9M114 30L105 16M146 30L155 16M26 62H13M20 55V69M231 24H245M238 17V31" /></g>
    </svg>
  );
}
