import { availableParallelism } from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import { logIndexTarget, type LogIndexTarget } from "./log-full-text.ts";

interface Job {
  target: LogIndexTarget;
  requested: boolean;
  wait: () => Promise<void>;
  finish: () => void;
}

// Instrumentation and the API routes can be in separate Next.js bundles.
const key = Symbol.for("study-log.log-prebuild.v1");
const scope = globalThis as typeof globalThis & { [key]?: Map<string, Job> };
const jobs = scope[key] ??= new Map<string, Job>();

export function logPrebuildActive() {
  return jobs.size > 0;
}

export function pendingLogPrebuild(root: string) {
  return jobs.get(root)?.wait;
}

export async function prebuildLogIndexes(targets = [logIndexTarget()]) {
  const pending = new Set<Job>();
  const requested = new Set<Job>();
  for (const target of targets) {
    if (!target || jobs.has(target.root)) continue;
    const { promise, resolve } = Promise.withResolvers<void>();
    const job: Job = {
      target, requested: false, finish: resolve,
      wait() {
        job.requested = true;
        if (pending.has(job)) requested.add(job);
        return promise;
      }
    };
    pending.add(job);
    jobs.set(target.root, job);
  }
  const total = pending.size;
  if (!total) return;

  const start = Date.now();
  let failed = 0, updated = 0;
  function complete(job: Job, count: number) {
    if (count < 0) failed++;
    else updated += count;
    jobs.delete(job.target.root);
    job.finish();
  }

  // Reserve CPU for interactive work. Each worker reuses its parser across
  // workspaces, with at most one writer per root, even during a login burst.
  const workers = Math.min(total, Math.max(1, availableParallelism() - 1), 2);
  function run() {
    return new Promise<void>((resolve) => {
      const built = process.env.NODE_ENV === "production";
      const entry = built ? ".next-build-cache/server/log-prebuild.cjs" : "lib/log-prebuild-worker.ts";
      const worker = new Worker(path.resolve(entry), {
        env: {}, execArgv: built ? [] : ["--experimental-strip-types"]
      });
      let current: Job | undefined;
      function advance() {
        current = (requested.size ? requested : pending).values().next().value;
        if (!current) {
          void worker.terminate();
          return;
        }
        pending.delete(current);
        requested.delete(current);
        worker.postMessage(current.target);
      }
      worker.on("message", (result: { count: number; paused: boolean } | "checkpoint") => {
        if (!current) return;
        // The worker holds no SQLite transaction at a checkpoint. Pause
        // background work only when a reader is waiting for another workspace.
        if (result === "checkpoint") {
          worker.postMessage(!current.requested && requested.size > 0);
          return;
        }
        if (result.paused) {
          updated += result.count;
          pending.add(current);
          if (current.requested) requested.add(current);
        } else {
          complete(current, result.count);
        }
        advance();
      });
      worker.on("error", () => { /* Exit releases the waiter without logging paths or source text. */ });
      worker.once("exit", () => {
        if (current) complete(current, -1);
        resolve();
      });
      advance();
    });
  }
  await Promise.allSettled(Array.from({ length: workers }, run));
  for (const job of pending) complete(job, -1);
  const summary = { workspaces: total, filesUpdated: updated, failed, elapsedMs: Date.now() - start };
  if (failed) console.warn("Log index prebuild incomplete", summary);
  else console.info("Log index prebuild complete", summary);
  return summary;
}
