import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { logReadResponse } from "@/lib/log-read-response";
import { listMonths } from "@/lib/log-store";

export const runtime = "nodejs";

export const GET = workspaceRoute(async (request: NextRequest) => {

  return logReadResponse("/api/logs/months", async () => ({ months: await listMonths() }));
});
