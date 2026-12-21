import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { relocateWebServer } from "./package-windows.mjs";

test("packaged server and client manifests share portable module IDs without the build directory", async t => {
  const root = "C:\\build space\\项目\\study-log-web";
  const web = await fs.mkdtemp(path.join(os.tmpdir(), "study-log-standalone-"));
  t.after(() => fs.rm(web, { recursive: true, force: true }));
  const cache = path.join(web, ".next-build-cache"), app = path.join(cache, "server", "app");
  await fs.mkdir(app, { recursive: true });
  const entry = path.join(web, "server.js"), config = path.join(cache, "required-server-files.json");
  const page = path.join(app, "page.js"), manifest = path.join(app, "page_client-reference-manifest.js");
  const id = root + "\\components\\Editor.tsx";
  await fs.writeFile(entry, "const nextConfig = " + JSON.stringify({ outputFileTracingRoot: root }));
  await fs.writeFile(config, JSON.stringify({ appDir: root, config: { turbopack: { root } } }));
  await fs.writeFile(page, JSON.stringify([id, encodeURIComponent(root + "\\app\\icon.png")]));
  await fs.writeFile(manifest, JSON.stringify({ [id]: { id: 31 } }));
  await relocateWebServer(web, root);
  const read = async file => JSON.parse(await fs.readFile(file, "utf8"));
  assert.equal(await fs.readFile(entry, "utf8"), 'const nextConfig = {"outputFileTracingRoot":"."}');
  assert.deepEqual(await read(config), { appDir: ".", config: { turbopack: { root: "." } } });
  const [key, icon] = await read(page);
  assert.equal(key, ".\\components\\Editor.tsx");
  assert.equal((await read(manifest))[key].id, 31);
  assert.equal(decodeURIComponent(icon), ".\\app\\icon.png");

  await fs.writeFile(page, JSON.stringify("C:\\build space\\项目\\ops\\instance.mjs"));
  await assert.rejects(relocateWebServer(web, root), /构建路径/);
});
