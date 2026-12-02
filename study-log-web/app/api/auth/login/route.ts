import { NextRequest, NextResponse } from "next/server";
import { setSessionCookie, verifyPassword } from "@/lib/auth";
import { workspaceLogin } from "@/lib/workspace-identity";

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  if (process.env.WORKSPACE_IDENTITY_URL) {
    if (!body || typeof body !== "object") return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
    return workspaceLogin(request, body as Record<string, unknown>);
  }
  const password = body && typeof body === "object" && "password" in body ? body.password : undefined;
  if (!verifyPassword(password)) {
    return NextResponse.json({ error: "密码错误，请重新输入" }, { status: 401 });
  }
  const response = NextResponse.json({ ok: true });
  setSessionCookie(response);
  return response;
}
