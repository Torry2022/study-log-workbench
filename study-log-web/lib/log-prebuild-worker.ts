import { once } from "node:events";
import { parentPort } from "node:worker_threads";
import type { LogIndexTarget } from "./log-full-text.ts";
import { prebuildLogIndex } from "./log-store.ts";

const port = parentPort!;
async function run() {
  for (;;) {
    const [target] = await once(port, "message") as [LogIndexTarget];
    let paused = false;
    try {
      const count = await prebuildLogIndex(target, async () => {
        port.postMessage("checkpoint");
        [paused] = await once(port, "message");
        return paused;
      });
      port.postMessage({ count, paused });
    } catch {
      // Keep paths, workspace identifiers and parser errors out of server logs.
      port.postMessage({ count: -1, paused: false });
    }
  }
}
void run();
