import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { getCookieSecure } from "./config";

const cookie = "study_log_workspace_session";

function identityRequest(request: NextRequest, action: string, body?: unknown) {
  const id = request.cookies.get(cookie)?.value;
  const headers = new Headers();
  if (id && /^[\w.-]+$/.test(id)) headers.set("Cookie", "JSESSIONID=" + id);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return fetch(new URL("/api/" + action, process.env.WORKSPACE_IDENTITY_URL), {
    method: body === undefined ? "GET" : "POST", headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store", redirect: "error", signal: AbortSignal.timeout(5000)
  });
}

export async function workspaceIdentity(request: NextRequest): Promise<string | null> {
  if (!request.cookies.has(cookie)) return null;
  const response = await identityRequest(request, "session");
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Workspace identity service unavailable");
  const value = await response.json();
  if (typeof value.workspace !== "string") throw new Error("Missing workspace identity");
  return value.workspace;
}

export async function workspaceModels(request: NextRequest) {
  const response = await identityRequest(request, "session/models");
  if (!response.ok) throw new Error("Workspace models unavailable");
  return await response.json() as { models: Array<{ id: string; name: string }>; remainingMicroCny: number };
}

export async function checkInvitation(request: NextRequest, token: string) {
  const result = await identityRequest(request, "join/check", { token });
  return new NextResponse(null, { status: result.ok ? 204 : result.status === 410 ? 410 : 503 });
}

export async function workspaceLogin(request: NextRequest, body: Record<string, unknown>) {
  const credentials = { username: body.username, password: body.password };
  const result = body.token
    ? await identityRequest(request, "join", { ...credentials, token: body.token })
    : await identityRequest(request, "login", credentials);
  if (!result.ok) {
    const error = result.status === 410 ? "邀请已失效" : result.status === 409 ? "账号已使用" : "请检查账号和密码";
    return NextResponse.json({ error }, { status: result.status });
  }
  const id = result.headers.getSetCookie().map(value => /^JSESSIONID=([\w.-]+);/i.exec(value)?.[1]).find(Boolean);
  if (!id) throw new Error("Missing workspace session");
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie, id, { httpOnly: true, sameSite: "lax", secure: getCookieSecure(), path: "/study-log" });
  return response;
}

export async function workspaceLogout(request: NextRequest) {
  const result = await identityRequest(request, "logout", {});
  if (!result.ok) return NextResponse.json({ error: "退出失败，请重试" }, { status: 503 });
  const response = NextResponse.json({ ok: true });
  response.cookies.set(cookie, "", { path: "/study-log", maxAge: 0 });
  return response;
}
