import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { listDayBackups, listDayHistory } from "@/lib/day-backup-store";
import { dayBackupHeaders, dayBackupErrorResponse } from "@/lib/day-backup-response";

export const runtime = "nodejs";
export const GET = workspaceRoute(async (request: NextRequest) => {
  try {
    const params = request.nextUrl.searchParams;
    const list = params.get("history") === "1" ? listDayHistory : listDayBackups;
    const backup = await list(params.get("date") || "", params.get("cursor") ?? undefined);
    return Response.json({ backup }, { headers: dayBackupHeaders });
  } catch (error) { return dayBackupErrorResponse(error); }
});
