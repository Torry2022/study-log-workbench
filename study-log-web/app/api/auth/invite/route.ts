import { NextRequest, NextResponse } from "next/server";
import { checkInvitation } from "@/lib/workspace-identity";

export async function POST(request: NextRequest) {
  if (!process.env.WORKSPACE_IDENTITY_URL) return new NextResponse(null, { status: 404 });
  const body = await request.json().catch(() => null);
  if (typeof body?.token !== "string" || !body.token || body.token.length > 128)
    return new NextResponse(null, { status: 410 });
  return checkInvitation(request, body.token);
}
