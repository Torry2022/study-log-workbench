import { NextRequest, NextResponse } from "next/server";
import { createAppToken, verifyPassword } from "@/lib/auth";
import { workspaceAppLogin } from "@/lib/workspace-identity";

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null);
  if (process.env.WORKSPACE_IDENTITY_URL) {
    if (!body || typeof body !== "object") return NextResponse.json({ error: "请输入账号和密码" }, { status: 400 });
    return workspaceAppLogin(request, body as Record<string, unknown>);
  }
  const password = body && typeof body === "object" && "password" in body ? body.password : undefined;
  if (!verifyPassword(password)) {
    return NextResponse.json({ error: "密码错误，请重新输入" }, { status: 401 });
  }
  return NextResponse.json({ ok: true, ...createAppToken() });
}
