import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { currentInstanceId } from "@/lib/instance-id";
import { restoreDayBackup } from "@/lib/day-backup-store";
import { dayBackupHeaders, dayBackupErrorResponse } from "@/lib/day-backup-response";

export const runtime = "nodejs";
export const POST = workspaceRoute(async (request: NextRequest) => {
  let body;
  try { body = await request.json(); }
  catch { return Response.json({ error: "请求正文必须是有效 JSON" }, { status: 400, headers: dayBackupHeaders }); }
  try {
    const instanceId = await currentInstanceId();
    return Response.json({ day: { ...await restoreDayBackup(body), instanceId } }, { headers: dayBackupHeaders });
  }
  catch (error) { return dayBackupErrorResponse(error); }
});
