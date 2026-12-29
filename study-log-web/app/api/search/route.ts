import { searchPreviews } from "@/lib/search-preview";
import { NextRequest } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { searchLogs, searchLogSections } from "@/lib/log-search";

export const runtime = "nodejs";

export const GET = workspaceRoute(async (request: NextRequest) => {
  const headers = { "Cache-Control": "no-store" };
  const params = request.nextUrl.searchParams;
  const scope = params.get("scope") ?? "all";
  const ignoreCase = params.get("ignoreCase") ?? "true";
  if (!["all", "heading"].includes(scope) || !["true", "false"].includes(ignoreCase)) {
    return Response.json({ error: "搜索范围或大小写参数无效" }, { status: 400, headers });
  }
  try {
    const q = params.get("q") || "";
    if (params.get("sections") === "1" && params.get("preview") === "1") {
      const results = await searchLogSections(q, { ignoreCase: ignoreCase !== "false", headingsOnly: scope === "heading" });
      return Response.json({ results }, { headers });
    }
    const results = await searchLogs(q, { ignoreCase: ignoreCase !== "false", headingsOnly: scope === "heading" });
    return Response.json({ results: params.get("preview") === "1" ? searchPreviews(results, q, ignoreCase !== "false") : results }, { headers });
  } catch {
    return Response.json({ error: "搜索失败，请检查日志源文件后重试" }, { status: 500, headers });
  }
});
