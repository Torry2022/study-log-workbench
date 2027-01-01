import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";

const scopePattern = /^(?:instance|hosted):[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const idPattern = /^[0-9a-f-]{32,36}$/i;
const allowedKinds = new Set(["log", "note"]);
const maxBody = 32 * 1024 * 1024;

function validBody(body) {
  return typeof body === "string" && Buffer.byteLength(body) <= maxBody;
}

function validate(draft, scope, id) {
  return draft && draft.scope === scope && draft.id === id && idPattern.test(id) &&
    allowedKinds.has(draft.kind) && typeof draft.label === "string" && draft.label.length <= 2048 &&
    typeof draft.target === "string" && draft.target.length <= 256 &&
    (draft.baseVersion === null || typeof draft.baseVersion === "string" && draft.baseVersion.length <= 256) &&
    validBody(draft.body) && (draft.submitted === undefined || draft.kind === "log" && validBody(draft.submitted)) &&
    (draft.baseDay === undefined || draft.kind === "log" && draft.baseDay &&
      typeof draft.baseDay.file === "string" && draft.baseDay.file.length <= 2048 &&
      typeof draft.baseDay.exists === "boolean" && validBody(draft.baseDay.body)) &&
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
  async function libraryId(file) {
    await assertNoLinks(file);
    const value = await fs.readFile(file, "utf8").catch(error => {
      if (error.code === "ENOENT") return null;
      throw error;
    });
    if (value !== null && !idPattern.test(value)) throw Error("无法确认本机草稿归属");
    return value;
  }
  return {
    async localOwner(library, previous, confirmLegacy) {
      // This marker moves with the directory but is outside the backup payload.
      const marker = path.join(library, ".desktop-draft-id");
      const existing = await libraryId(marker);
      const id = existing ?? crypto.randomUUID();
      const identity = path.join(library, "data", ".instance.json");
      await assertNoLinks(identity);
      const instance = JSON.parse(await fs.readFile(identity, "utf8"));
      const legacy = directory("local", "instance:" + instance.id);
      const binding = path.join(legacy, ".library-id");
      const assigned = await libraryId(binding);
      if (assigned === id) return "local";
      if (!existing) {
        // Older drafts carry only the server instance id. Never give them to a
        // newly restored copy, or guess when the last selected folder differs.
        const files = assigned ? [] : await fs.readdir(legacy).catch(error => {
          if (error.code === "ENOENT") return [];
          throw error;
        });
        const adopt = files.some(name => name.endsWith(".json") && idPattern.test(name.slice(0, -5))) &&
          (path.relative(previous, library) === "" || await confirmLegacy());
        await atomicPrivateFile(marker, id);
        if (adopt) {
          try { await atomicPrivateFile(binding, id); }
          catch (error) {
            // Leave a failed upgrade eligible for another attempt.
            if (await libraryId(marker) === id) await fs.unlink(marker);
            throw error;
          }
          return "local";
        }
      }
      return "local:" + id;
    },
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
        if (current && current.updatedAt >= draft.updatedAt) throw Error("草稿版本已变化");
        await atomicPrivateFile(destination, JSON.stringify(draft));
      });
    },
    async remove(owner, scope, id, updatedAt) {
      if (!Number.isSafeInteger(updatedAt) || updatedAt <= 0) throw Error("无法确认草稿版本");
      const destination = file(owner, scope, id);
      await serialized(destination, async () => {
        const current = await read(destination, scope, id);
        if (current && current.updatedAt === updatedAt) {
          await fs.unlink(destination).catch(error => { if (error.code !== "ENOENT") throw error; });
        }
      });
    }
  };
}
