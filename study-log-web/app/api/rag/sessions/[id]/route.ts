import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { deleteRagSession, getRagSession, getRagSessionHistory, renameRagSession, updateRagSession, type DeleteRagSessionInput, type RenameRagSessionInput, type SaveRagSessionInput } from "@/lib/rag-sessions-store";
import { ragSessionError, ragSessionHeaders, readRagSessionBody } from "@/lib/rag-session-http";

export const runtime = "nodejs";
type Context = { params: Promise<{ id: string }> };
export const GET = workspaceRoute(async (request: NextRequest, context: Context) => {
  try {
    const id = (await context.params).id, query = request.nextUrl.searchParams;
    const session = query.get("history") === "recent" ? await getRagSessionHistory(id, {
      from: query.get("from") || undefined, before: query.get("before") || undefined, around: query.get("around") || undefined
    }, query.get("version") || undefined) : await getRagSession(id);
    return Response.json({ session }, { headers: ragSessionHeaders });
  }
  catch (error) { return ragSessionError(error); }
});
export const PUT = workspaceRoute(async (request: NextRequest, context: Context) => {
  try { return Response.json({ session: await updateRagSession((await context.params).id, await readRagSessionBody(request) as SaveRagSessionInput) }, { headers: ragSessionHeaders }); }
  catch (error) { return ragSessionError(error); }
});
export const PATCH = workspaceRoute(async (request: NextRequest, context: Context) => {
  try { return Response.json({ session: await renameRagSession((await context.params).id, await readRagSessionBody(request) as RenameRagSessionInput) }, { headers: ragSessionHeaders }); }
  catch (error) { return ragSessionError(error); }
});
export const DELETE = workspaceRoute(async (request: NextRequest, context: Context) => {
  try { await deleteRagSession((await context.params).id, await readRagSessionBody(request) as DeleteRagSessionInput); return Response.json({ ok: true }, { headers: ragSessionHeaders }); }
  catch (error) { return ragSessionError(error); }
});
