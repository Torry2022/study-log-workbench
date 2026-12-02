import { NextRequest, NextResponse } from "next/server";
import { workspaceLogout } from "@/lib/workspace-identity";
import { clearSessionCookie } from "@/lib/auth";

export async function POST(request: NextRequest) {
  if (process.env.WORKSPACE_IDENTITY_URL) return workspaceLogout(request);
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
