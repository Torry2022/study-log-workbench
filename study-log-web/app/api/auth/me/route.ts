import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { workspaceIdentity } from "@/lib/workspace-identity";

export async function GET(request: NextRequest) {
  if (process.env.WORKSPACE_IDENTITY_URL) {
    return NextResponse.json({ authenticated: Boolean(await workspaceIdentity(request)), accounts: true }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ authenticated: isAuthenticated(request) });
}
