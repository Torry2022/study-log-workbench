import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const scopePattern = /^(?:instance|hosted):[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const idPattern = /^[0-9a-f-]{32,36}$/i;
const allowedKinds = new Set(["log", "note"]);

function validate(draft, scope, id) {
  return draft && draft.scope === scope && draft.id === id && idPattern.test(id) &&
    allowedKinds.has(draft.kind) && typeof draft.label === "string" && draft.label.length <= 2048 &&
    typeof draft.target === "string" && draft.target.length <= 256 &&
    (draft.baseVersion === null || typeof draft.baseVersion === "string" && draft.baseVersion.length <= 256) &&
    typeof draft.body === "string" && Buffer.byteLength(draft.body) <= 32 * 1024 * 1024 &&
    Number.isSafeInteger(draft.updatedAt) && draft.updatedAt > 0;
}

export function createEditorDraftStore(root, { atomicPrivateFile, privateDirectory, assertNoLinks }) {
  const running = new Map();
  let ready;
  function directory(owner, scope) {
    if (!scopePattern.test(scope)) throw Error("草稿归属无效");
    return path.join(root, crypto.createHash("sha256").update(JSON.stringify([owner, scope])).digest("hex"));
  }
  function file(owner, scope, id) {
    if (!idPattern.test(id)) throw Error("草稿标识无效");
    return path.join(directory(owner, scope), id + ".json");
  }
  function serialized(key, operation) {
    const earlier = running.get(key) ?? Promise.resolve();
    const next = earlier.catch(() => {}).then(operation);
    running.set(key, next);
    return next.finally(() => { if (running.get(key) === next) running.delete(key); });
  }
  async function read(file, scope, id) {
    try {
      await assertNoLinks(file);
      const draft = JSON.parse(await fs.readFile(file, "utf8"));
      return validate(draft, scope, id) ? draft : null;
    } catch (error) { if (error.code === "ENOENT" || error instanceof SyntaxError) return null; throw error; }
  }
  return {
    async list(owner, scope) {
      const folder = directory(owner, scope);
      const files = await assertNoLinks(folder).then(() => fs.readdir(folder)).catch(error => {
        if (error.code === "ENOENT") return [];
        throw error;
      });
      const ids = files.filter(name => name.endsWith(".json") && idPattern.test(name.slice(0, -5))).map(name => name.slice(0, -5));
      return (await Promise.all(ids.map(id => read(file(owner, scope, id), scope, id)))).filter(Boolean);
    },
    async write(owner, draft) {
      const { scope, id } = draft ?? {};
      if (!validate(draft, scope, id)) throw Error("草稿格式无效");
      const destination = file(owner, scope, id);
      await serialized(destination, async () => {
        await (ready ??= privateDirectory(root).catch(error => { ready = undefined; throw error; }));
        await assertNoLinks(path.dirname(destination));
        await fs.mkdir(path.dirname(destination), { mode: 0o700 }).catch(error => { if (error.code !== "EEXIST") throw error; });
        const current = await read(destination, scope, id);
        if (!current || current.updatedAt <= draft.updatedAt) await atomicPrivateFile(destination, JSON.stringify(draft));
      });
    },
    async remove(owner, scope, id, updatedAt) {
      const destination = file(owner, scope, id);
      await serialized(destination, async () => {
        const current = await read(destination, scope, id);
        if (current && (updatedAt === undefined || current.updatedAt === updatedAt)) {
          await fs.unlink(destination).catch(error => { if (error.code !== "ENOENT") throw error; });
        }
      });
    }
  };
}
