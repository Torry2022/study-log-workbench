"use client";
import { withBasePath } from "@/lib/base-path";
import { diagnosticFetch, recordLogin } from "@/lib/diagnostics";
import { Button, InlineStatus, LoginIdentity, PasswordInput } from "@study-log/ui";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { CircleAlert } from "lucide-react";
import { ServiceInformationDialog } from "./ServiceInformationDialog";

type LoginProps = { onAuthenticated: () => Promise<void>; notice?: string; accounts?: boolean };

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
  const [serviceOpen, setServiceOpen] = useState(false);
  const [invitation, setInvitation] = useState<"checking" | "ready" | "expired" | "error">(token === null ? "ready" : "checking");
  useEffect(() => {
    if (token === null || invitation !== "checking") return;
    const controller = new AbortController();
    diagnosticFetch(withBasePath("/api/auth/invite"), {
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
    if (token && !password.trim()) return setStatus("密码不能全是空格");
    if (token && new TextEncoder().encode(password).length > 72) return setStatus("密码超过 72 字节，请缩短后重试");
    const interrupted = token ? "未能确认注册结果，请先尝试登录" : "登录服务暂时不可用，请稍后重试";
    setBusy(true); setStatus("");
    try {
      const response = await diagnosticFetch(withBasePath("/api/auth/login"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(accounts ? { username, password, token } : { password }) });
      if (token && response.status === 410) {
        setPassword("");
        setInvitation("expired");
        return;
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok !== true) {
        if (response.status === 429) return setStatus("操作过于频繁，请稍后重试");
        if (token && response.status === 409) return setStatus("这个账号已被使用，请换一个账号");
        if (token && response.status === 400) return setStatus("创建账号失败，请检查填写内容后重试");
        if (!token && response.status === 401) return setStatus(accounts ? "请检查账号和密码" : "密码错误，请重新输入");
        if (!token && accounts && response.status === 400) return setStatus("请检查账号和密码");
        return setStatus(interrupted);
      }
      if (token) history.replaceState(null, "", window.location.pathname + window.location.search);
      setPassword("");
      await recordLogin();
      await onAuthenticated();
    } catch { setStatus(token ? interrupted : "无法连接工作台，请检查网络后重试"); }
    finally { setBusy(false); }
  }
  const form = (
    <form onSubmit={handleLogin}>
      {accounts && <div className="login-field">
        <label htmlFor="username">账号</label>
        <input id="username" aria-describedby={status ? "login-error" : undefined} autoFocus={!token} readOnly={busy} required maxLength={token ? 64 : undefined} autoComplete="username" value={username} onChange={event => { setUsername(event.target.value); setStatus(""); }} />
      </div>}
      <div className="login-field">
        <label htmlFor="password">{token ? "设置密码（至少 12 个字符）" : accounts ? "密码" : "访问密码"}</label>
        <PasswordInput
          id="password"
          value={password}
          readOnly={busy}
          onChange={(event) => {
            setPassword(event.target.value);
            if (status) setStatus("");
          }}
          minLength={token ? 12 : undefined}
          autoComplete={token ? "new-password" : "current-password"}
          aria-invalid={!accounts && Boolean(status)}
          aria-describedby={status ? "login-error" : undefined}
          autoFocus={!accounts}
        />
      </div>

      <div className="login-message-slot" aria-live="polite">
        <InlineStatus show={Boolean(status)}>
          <p id="login-error" className="login-error" role="alert">
            <CircleAlert size={15} aria-hidden="true" />
            <span>{status}</span>
          </p>
        </InlineStatus>
      </div>

      {token !== null && <div className="invitation-service"><p>记录保存在服务端，按账号分别管理</p><button className="login-link" type="button" onClick={() => setServiceOpen(true)}>资料与 AI 服务说明</button></div>}
      <Button variant="primary" className="login-submit" type="submit" busy={busy} disabled={!password || (accounts && !username.trim())}>
        <span>{busy ? (token ? "正在创建账号" : "正在登录") : token ? "创建账号并加入" : "登录"}</span>
      </Button>
    </form>
  );

  if (token !== null) {
    const ready = invitation === "ready";
    const title = ready ? "创建你的账号"
      : invitation === "expired" ? "邀请已失效" : invitation === "error" ? "暂时无法验证邀请" : "正在验证邀请";
    return (
      <main className="login-screen invitation-screen" aria-labelledby="invitation-title">
        <LoginIdentity className="invitation-welcome">
          <h1 id="invitation-title" aria-label="欢迎使用学习日志工作台">欢迎使用<br />学习日志工作台</h1>
        </LoginIdentity>
        <section className="login-access" aria-labelledby="invitation-form-title">
          <div className="login-access-inner invitation-form">
            <h2 id="invitation-form-title" aria-live="polite">{title}</h2>
            {ready && <>
              {form}
              <button type="button" disabled={busy} className="button secondary invitation-defer" onClick={returnToLogin}>暂不加入</button>
            </>}
            {invitation === "expired" && <p>已有账号可直接登录。如需新链接，请联系邀请人。</p>}
            {invitation === "error" && <>
              <p>请检查网络连接后重试，或稍后重新打开邀请链接。</p>
              <button type="button" className="button primary login-submit" onClick={() => setInvitation("checking")}>重新验证</button>
            </>}
            <button type="button" disabled={busy} className={invitation === "expired" ? "button primary login-submit" : "login-link invitation-sign-in"} onClick={returnToLogin}>{ready ? "已有账号，返回登录" : "返回登录"}</button>
          </div>
        </section>
        {serviceOpen && <ServiceInformationDialog onClose={() => setServiceOpen(false)} />}
      </main>
    );
  }

  return (<main className="login-screen" aria-labelledby="login-title">
        <LoginIdentity />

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
