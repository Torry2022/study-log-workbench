import { NextResponse } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { workspaceModels } from "@/lib/workspace-identity";

export const GET = workspaceRoute(async request => {
  if (!process.env.WORKSPACE_IDENTITY_URL) return NextResponse.json({ models: [] });
  try {
    return NextResponse.json({ models: await workspaceModels(request) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "读取可用模型失败" }, { status: 503 });
  }
});
