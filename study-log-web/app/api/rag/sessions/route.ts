import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { createRagSession, listRagSessions, type CreateRagSessionInput } from "@/lib/rag-sessions-store";
import { ragSessionError, ragSessionHeaders, readRagSessionBody } from "@/lib/rag-session-http";

export const runtime = "nodejs";
export const GET = workspaceRoute(async (request: NextRequest) => {
  try { return Response.json({ sessions: await listRagSessions(request.nextUrl.searchParams.get("q") || "") }, { headers: ragSessionHeaders }); }
  catch (error) { return ragSessionError(error); }
});
export const POST = workspaceRoute(async (request: NextRequest) => {
  try { return Response.json({ session: await createRagSession(await readRagSessionBody(request) as CreateRagSessionInput) }, { headers: ragSessionHeaders }); }
  catch (error) { return ragSessionError(error); }
});
