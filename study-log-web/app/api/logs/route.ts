import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { logReadResponse } from "@/lib/log-read-response";
import { listDays } from "@/lib/log-store";

export const runtime = "nodejs";

export const GET = workspaceRoute(async (request: NextRequest) => {

  const month = request.nextUrl.searchParams.get("month") || "";
  return logReadResponse("/api/logs", async () => ({ days: await listDays(month) }), 400);
});
