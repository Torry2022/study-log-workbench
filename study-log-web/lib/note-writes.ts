import { ApiRequestError, requestJson } from "@/lib/client-http";
import type { StudyNote, StudyNotesPayload } from "./notes-types";

type NoteFields = { title: string; body: string; insight: string; sources: string[]; tags: string[]; recordedAt: string };
export type NoteWrite = NoteFields & { id?: string; clientId?: string; baseVersion: string | null };

export function uncertainNoteWrite(error: unknown): boolean {
  return error instanceof TypeError || error instanceof ApiRequestError && (error.status >= 500 || error.code === "INVALID_RESPONSE");
}

export function matchesNotePayload(note: StudyNote, input: NoteFields): boolean {
  const clean = (values: string[]) => [...new Set(values.map(value => value.replace(/\s+/g, " ").trim()).filter(Boolean))];
  const timestamp = input.recordedAt.length === 16 ? input.recordedAt + ":00" : input.recordedAt.replace(/\+08:00$/, "");
  return note.title === input.title.replace(/\s+/g, " ").trim() && note.body === input.body.replace(/\r\n/g, "\n").trim() &&
    note.insight === input.insight.replace(/\r\n/g, "\n").trim() && JSON.stringify(note.sources) === JSON.stringify(clean(input.sources)) &&
    JSON.stringify(note.tags) === JSON.stringify(clean(input.tags)) && note.recordedAt === timestamp + "+08:00";
}

async function readBack(id: string, signal?: AbortSignal) {
  const latest = await requestJson<StudyNotesPayload>("/api/notes", { signal }).catch(() => null);
  signal?.throwIfAborted();
  if (!Array.isArray(latest?.notes)) throw new Error("无法确认上次操作的结果，请检查网络后重试");
  return latest.notes.find(note => note.id === id);
}

// A failed response may follow a committed write. Verify its identity and contents before accepting it.
export async function saveNote(input: NoteWrite, pending: { current: NoteWrite | null }, signal?: AbortSignal) {
  const id = input.id || input.clientId;
  if (!id) throw new Error("随记标识缺失，请保留正文后重新打开编辑器");
  const previous = pending.current;
  if (previous && (previous.id || previous.clientId) === id && previous.baseVersion === input.baseVersion) {
    const prior = await readBack(id, signal);
    if (prior && prior.version !== previous.baseVersion && matchesNotePayload(prior, previous)) {
      pending.current = null;
      return { note: prior, keepChanges: !matchesNotePayload(prior, input) };
    }
  }
  pending.current = null;
  try {
    const result = await requestJson<{ note: StudyNote }>("/api/notes", {
      method: input.id ? "PATCH" : "POST", body: JSON.stringify(input), signal
    });
    if (result?.note?.id === id && result.note.version && matchesNotePayload(result.note, input)) {
      return { note: result.note, keepChanges: false };
    }
  } catch (error) {
    if (!uncertainNoteWrite(error)) throw error;
  }
  pending.current = input;
  const note = await readBack(id, signal);
  if (!note || note.version === input.baseVersion || !matchesNotePayload(note, input)) {
    throw new Error("保存结果尚未确认，当前修改已保留，请重试");
  }
  pending.current = null;
  return { note, keepChanges: false };
}

export async function deleteSavedNote(note: StudyNote, signal?: AbortSignal) {
  try {
    await requestJson("/api/notes", { method: "DELETE", body: JSON.stringify({ id: note.id, baseVersion: note.version }), signal });
  } catch (error) {
    if (!uncertainNoteWrite(error)) throw error;
    if (await readBack(note.id, signal)) throw new Error("删除结果尚未确认，请刷新后重试");
  }
}
