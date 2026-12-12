import { recordServerDiagnostic } from "./server-diagnostics";
import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getAppPassword, getCookieSecure, getSessionSecret } from "@/lib/config";

const COOKIE_NAME = "study_log_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const APP_TOKEN_AUDIENCE = "study-log-app";

interface SessionPayload {
  exp: number;
  sub: "owner";
  aud?: never;
}

interface AppTokenPayload {
  exp: number;
  sub: "owner";
  aud: typeof APP_TOKEN_AUDIENCE;
}

function sign(value: string): string {
  return crypto.createHmac("sha256", getSessionSecret()).update(value).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyPassword(password: unknown): boolean {
  if (process.env.WORKSPACE_IDENTITY_URL) return false;
  if (typeof password !== "string") return false;
  const expected = getAppPassword();
  if (!expected) return false;
  return safeEqual(password, expected);
}

export function createSessionToken(): string {
  const payload: SessionPayload = {
    sub: "owner",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return `${body}.${sign(body)}`;
}

export function createAppToken(): { token: string; expiresAt: string } {
  const expiresAtSeconds = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload: AppTokenPayload = {
    sub: "owner",
    aud: APP_TOKEN_AUDIENCE,
    exp: expiresAtSeconds
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  return {
    token: `${body}.${sign(body)}`,
    expiresAt: new Date(expiresAtSeconds * 1000).toISOString()
  };
}

function readSignedPayload(token: string): unknown | null {
  if (token.split(".").length !== 2) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature || !safeEqual(sign(body), signature)) return null;

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function isActiveOwner(payload: unknown): payload is { sub: "owner"; exp: number } {
  if (!payload || typeof payload !== "object") return false;
  const value = payload as { sub?: unknown; exp?: unknown };
  return value.sub === "owner"
    && typeof value.exp === "number"
    && Number.isFinite(value.exp)
    && value.exp > Math.floor(Date.now() / 1000);
}

export function isCookieAuthenticated(request: NextRequest): boolean {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const payload = readSignedPayload(token);
  return isActiveOwner(payload)
    && !("aud" in payload);
}

export function isAppTokenAuthenticated(request: NextRequest): boolean {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const payload = readSignedPayload(match[1]);
  return isActiveOwner(payload)
    && "aud" in payload
    && payload.aud === APP_TOKEN_AUDIENCE;
}

export function isAuthenticated(request: NextRequest): boolean {
  if (process.env.WORKSPACE_IDENTITY_URL) return false;
  const authenticated = isCookieAuthenticated(request) || isAppTokenAuthenticated(request);
  if (!authenticated) {
    const bearer = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") || "");
    const token = bearer?.[1] || request.cookies.get(COOKIE_NAME)?.value;
    const signed = token ? readSignedPayload(token) as { sub?: unknown; exp?: unknown; aud?: unknown } | null : null;
    const audience = bearer ? signed?.aud === APP_TOKEN_AUDIENCE : signed && !("aud" in signed);
    const expired = audience && signed?.sub === "owner" && typeof signed.exp === "number" && signed.exp <= Math.floor(Date.now()/1000);
    recordServerDiagnostic({ event: "auth.rejected", operation: "auth", status: 401, code: expired ? 1 : token ? 2 : 3,
      requestId: request.headers.get("X-Study-Log-Request") || undefined, flowId: request.headers.get("X-Study-Log-Trace") || undefined });
  }
  return authenticated;
}

export function setSessionCookie(response: NextResponse): void {
  response.cookies.set(COOKIE_NAME, createSessionToken(), {
    httpOnly: true,
    sameSite: "lax",
    secure: getCookieSecure(),
    path: "/",
    maxAge: SESSION_TTL_SECONDS
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: getCookieSecure(),
    path: "/",
    maxAge: 0
  });
}

export function requireAuth(request: NextRequest): NextResponse | null {
  if (process.env.WORKSPACE_IDENTITY_URL) return NextResponse.json({ error: "此功能尚未开放" }, { status: 403 });
  if (isAuthenticated(request)) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
}

export function workspaceRoute<Args extends unknown[]>(action: (request: NextRequest, ...args: Args) => Promise<Response>) {
  return async (request: NextRequest, ...args: Args) => {
    if (!process.env.WORKSPACE_IDENTITY_URL) {
      return requireAuth(request) ?? action(request, ...args);
    }
    const { workspaceIdentity, sessionUnavailable } = await import("./workspace-identity");
    const { getBackupRoot, getLogRoot, withWorkspace } = await import("./config");
    const fs = await import("node:fs/promises");
    const { ensureWorkspaceLogs } = await import("./workspace-logs");
    const id = await workspaceIdentity(request).catch(sessionUnavailable);
    if (id instanceof NextResponse) return id;
    if (!id) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
    const expected = request.headers.get("X-Study-Log-Workspace");
    if (expected && expected !== id) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
    return withWorkspace(id, async () => {
      await Promise.all([ensureWorkspaceLogs(getLogRoot()), fs.mkdir(getBackupRoot(), { recursive: true, mode: 0o700 })]);
      return action(request, ...args);
    });
  };
}
