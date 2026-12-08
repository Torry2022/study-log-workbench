import { NextRequest, NextResponse } from "next/server";
import { workspaceServiceInformation } from "@/lib/workspace-identity";

export async function GET(request: NextRequest) {
  if (!process.env.WORKSPACE_IDENTITY_URL) return new NextResponse(null, { status: 404 });
  try { return await workspaceServiceInformation(request); }
  catch { return NextResponse.json({ error: "服务说明暂时无法读取" }, { status: 503 }); }
}
