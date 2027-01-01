"use client";

import { diagnosticFetch, recordDiagnostic } from "@/lib/diagnostics";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AUTH_EXPIRED_EVENT, cancelWorkspaceRequests, requestJson } from "@/lib/client-http";
import { withBasePath } from "@/lib/base-path";
import { setClientWorkspace, workspaceHeaders } from "@/lib/client-workspace";
import { Button, WorkspaceState } from "@study-log/ui";
import { LoginScreen } from "./LoginScreen";

const SessionContext = createContext({ active: false, hosted: false, instanceId: null as string | null, username: "", onboardingPending: false, finishOnboarding: async () => {}, logout: async () => {} });
export const useSession = () => useContext(SessionContext);

async function readInstance(signal?: AbortSignal): Promise<string> {
  const result = await requestJson<{ instanceId?: string; authentication?: { accounts?: boolean } }>("/api/capabilities", { signal });
  if (!result?.instanceId || result.authentication?.accounts) throw Error("无法确认工作台");
  return result.instanceId;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [hasWorkspace, setHasWorkspace] = useState(false);
  const [accounts, setAccounts] = useState(false);
  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [onboardingPending, setOnboardingPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [connectionError, setConnectionError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (authenticated === false || connectionError) window.__studyLogReload?.finish();
  }, [authenticated, connectionError]);
  useEffect(() => {
    const controller = new AbortController();
    let hosted = false;
    setConnectionError("");
    requestJson<{ authenticated: boolean; accounts?: boolean; workspace?: string | null; username?: string; onboardingPending?: boolean }>(
      "/api/auth/me", { signal: controller.signal, cache: "no-store" }
    )
      .then(value => {
        if (controller.signal.aborted) return;
        if (typeof value?.authenticated !== "boolean" ||
            (value.accounts && value.authenticated && (typeof value.workspace !== "string" || !value.workspace))) {
          throw new Error("无法确认登录状态");
        }
        window.addEventListener(AUTH_EXPIRED_EVENT, expire);
        setClientWorkspace(value.workspace || "");
        if (value.accounts) {
          try {
            if (sessionStorage.getItem("study-log:last-workspace") !== value.workspace) window.__studyLogReload?.finish();
            sessionStorage.setItem("study-log:last-workspace", value.workspace || "");
          } catch { window.__studyLogReload?.finish(); }
        }
        hosted = value.accounts === true;
        setAccounts(hosted);
        setUsername(hosted && value.authenticated && typeof value.username === "string" ? value.username : "");
        setOnboardingPending(value.onboardingPending === true);
        recordDiagnostic(value.authenticated ? "auth.accepted" : "auth.rejected", { operation: "auth" });
        setAuthenticated(value.authenticated);
        setHasWorkspace(value.authenticated);
      })
      .catch(() => { if (!controller.signal.aborted) setConnectionError("暂时无法确认登录状态，请检查连接后重试。"); });
    const expire = () => {
      cancelWorkspaceRequests();
      recordDiagnostic("auth.rejected"); setAuthenticated(false);
      if (hosted) setHasWorkspace(false);
      setNotice(hosted ? "请重新登录工作台" : "登录已过期，请重新登录以继续；当前工作区保留在此页面中");
    };
    return () => { controller.abort(); window.removeEventListener(AUTH_EXPIRED_EVENT, expire); };
  }, [attempt]);

  // A password session may expire with the editor still mounted. Keep its
  // identity until a successful re-login or an explicit sign-out.
  useEffect(() => {
    if (!authenticated || accounts || instanceId !== null) return;
    const controller = new AbortController();
    readInstance(controller.signal).then(id => {
      if (!controller.signal.aborted) setInstanceId(id);
    }).catch(() => { if (!controller.signal.aborted) setInstanceId(""); });
    return () => controller.abort();
  }, [authenticated, accounts, instanceId]);

  async function resume() {
    if (accounts) { window.location.reload(); return; }
    if (hasWorkspace) {
      const current = await readInstance().catch(() => "");
      if (!current || !instanceId) {
        setNotice("无法确认原工作台，请检查连接后重试。未保存的内容仍留在本页。");
        return;
      }
      if (current !== instanceId) {
        setNotice("工作台已更换。请切回原工作台找回未保存的内容，或刷新页面进入新工作台。");
        return;
      }
    }
    cancelWorkspaceRequests(); setHasWorkspace(true); setAuthenticated(true); setNotice("");
  }

  const sessionEvents = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    if (!hasWorkspace || typeof BroadcastChannel !== "function") return;
    const channel = new BroadcastChannel("study-log:session");
    sessionEvents.current = channel;
    channel.onmessage = event => {
      if (event.data === "logout") signedOut("已在其他标签页退出登录");
    };
    return () => { channel.close(); sessionEvents.current = null; };
  }, [hasWorkspace]);

  function signedOut(message: string) {
    cancelWorkspaceRequests();
    recordDiagnostic("auth.logout");
    setAuthenticated(false);
    setHasWorkspace(false);
    setInstanceId(null);
    setNotice(message);
  }

  async function logout() {
    const response = await diagnosticFetch(withBasePath("/api/auth/logout"), { method: "POST" });
    if (!response.ok) throw new Error("退出失败，请重试");
    sessionEvents.current?.postMessage("logout");
    signedOut("");
  }

  async function finishOnboarding() {
    setOnboardingPending(false);
    const response = await diagnosticFetch(withBasePath("/api/auth/onboarding"), { method: "POST", headers: workspaceHeaders() });
    if (!response.ok) throw new Error("引导进度暂时无法保存");
  }

  if (authenticated === null) {
    return <main><WorkspaceState kind={connectionError ? "error" : "loading"} title={connectionError ? "连接失败" : "正在连接学习日志"}
      description={connectionError || undefined} layout="fullscreen"
      actions={connectionError ? <Button variant="secondary" onClick={() => setAttempt(value => value + 1)}>重试连接</Button> : undefined} /></main>;
  }
  return <SessionContext.Provider value={{ active: authenticated, hosted: accounts, instanceId, username: authenticated ? username : "", onboardingPending, finishOnboarding, logout }}>
    {!authenticated && <LoginScreen accounts={accounts} notice={notice} onAuthenticated={resume} />}
    {hasWorkspace && <div hidden={!authenticated}>{children}</div>}
  </SessionContext.Provider>;
}
