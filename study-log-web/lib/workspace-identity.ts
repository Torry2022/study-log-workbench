import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getCookieSecure } from "./config";

const cookie = "study_log_workspace_session";
const appCookie = "study_log_workspace_app_session";

function applicationAuthorization(request: NextRequest) {
  const token = request.cookies.get(appCookie)?.value;
  const value = request.headers?.get("authorization") ?? (token ? "Bearer " + token : null);
  return value === null ? null : /^Bearer [A-Za-z0-9_-]{43}$/.test(value) ? value : "Bearer invalid";
}

function identityRequest(request: NextRequest, action: string, body?: unknown, signal = AbortSignal.timeout(5000)) {
  const id = request.cookies.get(cookie)?.value;
  const headers = new Headers();
  const authorization = applicationAuthorization(request);
  if (authorization !== null) headers.set("Authorization", authorization);
  else if (id && /^[\w.-]+$/.test(id)) headers.set("Cookie", "JSESSIONID=" + id);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return fetch(new URL("/api/" + action, process.env.WORKSPACE_IDENTITY_URL), {
    method: body === undefined ? "GET" : "POST", headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", redirect: "error", signal
  });
}

export async function workspaceSession(request: NextRequest): Promise<{ workspace: string; username?: string; onboardingComplete?: boolean } | null> {
  if (!request.cookies.has(cookie) && applicationAuthorization(request) === null) return null;
  const signal = AbortSignal.timeout(5000);
  async function readSession() {
    const response = await identityRequest(request, "session", undefined, signal);
    if (response.status === 401) return null;
    if (!response.ok) throw new Error("Workspace identity service unavailable");
    const value = await response.json();
    if (typeof value.workspace !== "string" || !value.workspace) throw new Error("Missing workspace identity");
    return value;
  }
  try {
    return await readSession();
  } catch (error) {
    const code = (error as { cause?: { code?: string } })?.cause?.code;
    if (signal.aborted || (code !== "ECONNRESET" && code !== "UND_ERR_SOCKET")) throw error;
    return readSession();
  }
}

export function sessionUnavailable() {
  return NextResponse.json({ error: "暂时无法确认登录状态，请稍后重试" }, { status: 503, headers: { "Cache-Control": "no-store" } });
}

export async function workspaceIdentity(request: NextRequest): Promise<string | null> {
  return (await workspaceSession(request))?.workspace ?? null;
}

export async function completeWorkspaceOnboarding(request: NextRequest) {
  const result = await identityRequest(request, "session/onboarding", {});
  return new NextResponse(null, { status: result.ok ? 204 : result.status === 401 ? 401 : 503 });
}

export async function workspaceServiceInformation(request: NextRequest) {
  const result = await identityRequest(request, "service");
  if (!result.ok) return NextResponse.json({ error: "服务说明暂时无法读取" }, { status: 503 });
  const value = await result.json();
  if (!Array.isArray(value.modelProviders) || value.modelProviders.some((name: unknown) => typeof name !== "string"))
    return NextResponse.json({ error: "服务说明暂时无法读取" }, { status: 503 });
  return NextResponse.json({ modelProviders: value.modelProviders }, { headers: { "Cache-Control": "no-store" } });
}

export async function workspaceModels(request: NextRequest) {
  const response = await identityRequest(request, "session/models");
  if (!response.ok) throw new Error("Workspace models unavailable");
  return await response.json() as import("./platform-credit").ModelAccess;
}

export async function checkInvitation(request: NextRequest, token: string) {
  const result = await identityRequest(request, "join/check", { token });
  return new NextResponse(null, { status: result.ok ? 204 : result.status === 410 ? 410 : 503 });
}

function loginFailure(status: number, joining = false) {
  let error = joining ? "创建账号失败，请检查填写内容后重试" : "请检查账号和密码";
  if (status === 410) error = "邀请已失效";
  if (status === 409) error = "这个账号已被使用，请换一个账号";
  if (status === 429) error = "操作过于频繁，请稍后重试";
  if (status >= 500) error = joining ? "未能确认注册结果，请先尝试登录" : "登录服务暂时不可用，请稍后重试";
  return NextResponse.json({ error }, { status });
}

export async function workspaceLogin(request: NextRequest, body: Record<string, unknown>) {
  const credentials = { username: body.username, password: body.password };
  const result = body.token
    ? await identityRequest(request, "join", { ...credentials, token: body.token })
    : await identityRequest(request, "login", credentials);
  if (!result.ok) return loginFailure(result.status, Boolean(body.token));
  const id = result.headers.getSetCookie().map(value => /^JSESSIONID=([\w.-]+);/i.exec(value)?.[1]).find(Boolean);
  if (!id) throw new Error("Missing workspace session");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(appCookie, "", { path: "/study-log", maxAge: 0 });
  response.cookies.set(cookie, id, { httpOnly: true, sameSite: "lax", secure: getCookieSecure(), path: "/study-log" });
  return response;
}

export async function workspaceAppLogin(request: NextRequest, body: Record<string, unknown>) {
  const result = await identityRequest(request, "app-login", { username: body.username, password: body.password });
  if (!result.ok) return loginFailure(result.status);
  const value = await result.json();
  const expires = Date.parse(value.expiresAt);
  if (typeof value.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(value.token) ||
    !Number.isFinite(expires) || expires <= Date.now() || typeof value.workspace !== "string" ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value.workspace)) throw new Error("Invalid workspace app session");
  const response = NextResponse.json({ ok: true, token: value.token, expiresAt: value.expiresAt, workspace: value.workspace });
  response.cookies.set(cookie, "", { path: "/study-log", maxAge: 0 });
  response.cookies.set(appCookie, value.token, { httpOnly: true, sameSite: "lax", secure: getCookieSecure(),
    path: "/study-log", maxAge: Math.floor((expires - Date.now()) / 1000) });
  return response;
}

export async function workspaceLogout(request: NextRequest) {
  const result = await identityRequest(request, "logout", {});
  if (!result.ok) return NextResponse.json({ error: "退出失败，请重试" }, { status: 503 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie, "", { path: "/study-log", maxAge: 0 });
  response.cookies.set(appCookie, "", { path: "/study-log", maxAge: 0 });
  return response;
}
