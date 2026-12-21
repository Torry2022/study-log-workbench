import { logPrebuildActive } from "@/lib/log-prebuild";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// A batch rollout can wait for the queue to drain. Individual failures use
// the normal scan fallback and must not keep other workspaces offline.
export function HEAD() {
  return new Response(null, {
    status: logPrebuildActive() ? 503 : 204,
    headers: { "Cache-Control": "no-store" }
  });
}
