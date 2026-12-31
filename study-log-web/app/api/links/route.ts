import { NextRequest, NextResponse } from "next/server";
import { workspaceRoute } from "@/lib/auth";
import { searchInternalLinkCandidates, verifyInternalLinkTarget } from "@/lib/internal-link-search";
import { logReadResponse } from "@/lib/log-read-response";
import { isValidLogDate } from "@/lib/study-date";

export const runtime = "nodejs";

export const GET = workspaceRoute(async (request: NextRequest) => {
  const params = request.nextUrl.searchParams;
  const query = params.get("query") || "";
  const date = params.get("date") || undefined;
  const verify = params.get("verify");
  const invalid = (error: string) => NextResponse.json({ error }, { status: 400, headers: { "Cache-Control": "no-store" } });
  if (date && !isValidLogDate(date)) return invalid("日期无效，请选择有效日期");
  if (verify !== null) {
    if (!date || !/^[a-f0-9]{64}$/.test(verify)) return invalid("请重新选择要引用的日志");
    return logReadResponse("/api/links", async () => ({ valid: await verifyInternalLinkTarget(date, verify) }));
  }
  if (query.length > 500) return invalid("搜索文字不能超过 500 个字符");
  const limit = Number(params.get("limit") || "40");
  const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 80) : 40;
  const offset = Number(params.get("offset") || "0");
  if (!Number.isSafeInteger(offset) || offset < 0) return invalid("分页位置无效");
  return logReadResponse("/api/links", async () => {
    const results = await searchInternalLinkCandidates(query, safeLimit + 1, {
      ignoreCase: params.get("ignoreCase") !== "false",
      headingsOnly: params.get("scope") === "heading",
      editor: params.get("editor") === "1",
      date,
      offset
    });
    return { results: results.slice(0, safeLimit), hasMore: results.length > safeLimit };
  });
});
