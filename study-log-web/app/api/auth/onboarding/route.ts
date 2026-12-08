import { NextRequest, NextResponse } from "next/server";
import { completeWorkspaceOnboarding } from "@/lib/workspace-identity";
import { workspaceRoute } from "@/lib/auth";

export const POST = workspaceRoute(async (request: NextRequest) => {
  if (!process.env.WORKSPACE_IDENTITY_URL) return new NextResponse(null, { status: 404 });
  return completeWorkspaceOnboarding(request);
});
