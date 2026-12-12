import { NextRequest, NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { sessionUnavailable, workspaceSession } from "@/lib/workspace-identity";

export async function GET(request: NextRequest) {
  if (process.env.WORKSPACE_IDENTITY_URL) {
    const session = await workspaceSession(request).catch(sessionUnavailable);
    if (session instanceof NextResponse) return session;
    return NextResponse.json({ authenticated: Boolean(session), accounts: true, workspace: session?.workspace ?? null, username: session?.username,
      onboardingPending: session?.onboardingComplete === false }, { headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ authenticated: isAuthenticated(request) });
}
