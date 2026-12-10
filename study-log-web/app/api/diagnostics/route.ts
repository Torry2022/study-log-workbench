import { NextRequest, NextResponse } from 'next/server';
import { isAuthenticated } from '@/lib/auth';
import { serverDiagnosticExport, clearServerDiagnostics } from '@/lib/server-diagnostics';
export const runtime = 'nodejs';
function owner(request: NextRequest) { return !process.env.WORKSPACE_IDENTITY_URL && isAuthenticated(request); }
export async function GET(request: NextRequest) {
  if (!owner(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const hours = Number(request.nextUrl.searchParams.get('hours') ?? 24);
  return new Response(await serverDiagnosticExport(hours), { headers: { 'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': 'attachment; filename="study-log-server-diagnostics.json"', 'Cache-Control': 'no-store' } });
}
export async function DELETE(request: NextRequest) {
  if (!owner(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  // A separate same-origin assertion protects the destructive action with cookie authentication.
  if (request.headers.get('origin') !== request.nextUrl.origin) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  await clearServerDiagnostics(); return NextResponse.json({ ok: true });
}
