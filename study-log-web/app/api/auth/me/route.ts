import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { workspaceIdentity } from "@/lib/workspace-identity";

export async function GET(request: NextRequest) {
  if (process.env.WORKSPACE_IDENTITY_URL) {
    const workspace = await workspaceIdentity(request);
    return NextResponse.json({ authenticated: Boolean(workspace), accounts: true, workspace }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ authenticated: isAuthenticated(request) });
}
