import { build } from "esbuild";
import { copyFile } from "node:fs/promises";
import path from "node:path";

// Keep the worker private to the server, including standalone Docker and desktop builds.
const output = ".next-build-cache/server/log-prebuild.cjs";
await build({
  entryPoints: ["lib/log-prebuild-worker.ts"],
  outfile: output,
  bundle: true,
  platform: "node",
  target: "node22"
});
await copyFile(output, path.join(".next-build-cache/standalone", output));
