import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { workspaceAiRuntime } from "@/lib/ai-operation-runtime";
import { aiOperationError } from "@/lib/ai-operation-route";
export const runtime = "nodejs";
export const POST = workspaceRoute(async (_request: NextRequest, context: { params: Promise<{ id: string }> }) => {
  try { return Response.json({ operation: workspaceAiRuntime().cancel((await context.params).id) }, { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return aiOperationError(error); }
});
