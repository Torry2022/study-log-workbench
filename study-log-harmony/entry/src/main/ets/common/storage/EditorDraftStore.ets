import { fileIo } from '@kit.CoreFileKit';
import { common } from '@kit.AbilityKit';
import { appFeedback } from '../ui/AppFeedback';

export interface EditorDraft {
  scope: string;
  kind: string;
  target: string;
  label: string;
  body: string;
  baseVersion: string | null;
  updatedAt: number;
}

class PendingDraft {
  draft: EditorDraft;
  idle: number = -1;
  maximum: number = -1;

  constructor(draft: EditorDraft) { this.draft = draft; }
}

class EditorDraftStore {
  private directory: string = '';
  private pending: Map<string, PendingDraft> = new Map();
  private warned: boolean = false;

  initialize(context: common.Context): void {
    this.directory = context.getApplicationContext().filesDir + '/editor-drafts';
    if (!fileIo.accessSync(this.directory)) fileIo.mkdirSync(this.directory);
  }

  private folder(scope: string): string {
    if (!this.directory || !scope || !/^[a-zA-Z0-9_-]{1,100}$/.test(scope)) throw new Error('无效的草稿范围');
    return this.directory + '/' + scope;
  }

  private path(scope: string, kind: string, target: string): string {
    if ((kind !== 'log' && kind !== 'note') || !/^[a-zA-Z0-9_-]{1,120}$/.test(target)) {
      throw new Error('无效的草稿目标');
    }
    return this.folder(scope) + '/' + kind + '-' + target + '.json';
  }

  list(scope: string): EditorDraft[] {
    const directory = this.folder(scope);
    if (!fileIo.accessSync(directory)) return [];
    const drafts: EditorDraft[] = [];
    for (const name of fileIo.listFileSync(directory)) {
      if (!name.endsWith('.json')) continue;
      try {
        const draft = JSON.parse(fileIo.readTextSync(directory + '/' + name)) as EditorDraft;
        if (draft.scope === scope && this.path(scope, draft.kind, draft.target) === directory + '/' + name &&
          typeof draft.body === 'string' && typeof draft.label === 'string' && typeof draft.updatedAt === 'number' &&
          (draft.baseVersion === null || typeof draft.baseVersion === 'string')) drafts.push(draft);
      } catch (_) { /* A damaged draft cannot prevent restoration of the other records. */ }
    }
    return drafts.sort((left: EditorDraft, right: EditorDraft) => right.updatedAt - left.updatedAt);
  }

  find(scope: string, kind: string, target: string): EditorDraft | undefined {
    try {
      return this.list(scope).find((draft: EditorDraft) => draft.kind === kind && draft.target === target);
    } catch (_) {
      appFeedback.show('本机草稿读取失败，请检查设备存储', 'error');
      return undefined;
    }
  }

  private noteListChanged(): void {
    AppStorage.setOrCreate<number>('editorNoteDraftRevision',
      (AppStorage.get<number>('editorNoteDraftRevision') ?? 0) + 1);
  }

  write(draft: EditorDraft): void {
    const directory = this.folder(draft.scope);
    const path = this.path(draft.scope, draft.kind, draft.target);
    if (!fileIo.accessSync(directory)) fileIo.mkdirSync(directory);
    const temp = path + '.tmp';
    const file = fileIo.openSync(temp, fileIo.OpenMode.CREATE | fileIo.OpenMode.WRITE_ONLY | fileIo.OpenMode.TRUNC);
    try {
      fileIo.writeSync(file.fd, JSON.stringify(draft));
      fileIo.fsyncSync(file.fd);
    } finally {
      fileIo.closeSync(file);
    }
    const isNewNote = draft.kind === 'note' && !draft.baseVersion;
    fileIo.renameSync(temp, path);
    if (isNewNote) this.noteListChanged();
  }

  schedule(draft: EditorDraft): void {
    const path = this.path(draft.scope, draft.kind, draft.target);
    let entry = this.pending.get(path);
    if (!entry) {
      entry = new PendingDraft(draft);
      this.pending.set(path, entry);
      entry.maximum = setTimeout((): void => { this.flushPath(path); }, 1000);
    }
    clearTimeout(entry.idle);
    entry.draft = draft;
    entry.idle = setTimeout((): void => { this.flushPath(path); }, 300);
  }

  private flushPath(path: string): void {
    const entry = this.pending.get(path);
    if (!entry) return;
    clearTimeout(entry.idle);
    clearTimeout(entry.maximum);
    try {
      this.write(entry.draft);
      this.pending.delete(path);
      this.warned = false;
    } catch (_) {
      if (!this.warned) appFeedback.show('本机草稿暂存失败，请及时保存或复制当前内容', 'error');
      this.warned = true;
      this.pending.delete(path);
    }
  }

  flush(): void {
    this.pending.forEach((_entry: PendingDraft, path: string) => this.flushPath(path));
  }

  remove(scope: string, kind: string, target: string): void {
    const path = this.path(scope, kind, target);
    const entry = this.pending.get(path);
    if (entry) {
      clearTimeout(entry.idle);
      clearTimeout(entry.maximum);
      this.pending.delete(path);
    }
    if (fileIo.accessSync(path)) {
      fileIo.unlinkSync(path);
      if (kind === 'note') this.noteListChanged();
    }
  }
}

export const editorDrafts = new EditorDraftStore();

export class EditorDraftCapture {
  private active?: EditorDraft;

  update(draft: EditorDraft): void {
    try {
      if (this.active && (this.active.scope !== draft.scope || this.active.target !== draft.target)) editorDrafts.flush();
      this.active = draft;
      editorDrafts.schedule(draft);
    } catch (_) { appFeedback.show('本机草稿暂存失败，请及时保存或复制当前内容', 'error'); }
  }

  clear(scope: string, target: string): void {
    const active = this.active;
    if (!active || active.scope !== scope || active.target !== target) return;
    this.active = undefined;
    try { editorDrafts.remove(active.scope, active.kind, active.target); }
    catch (_) { appFeedback.show('本机草稿清理失败', 'error'); }
  }

  move(draft: EditorDraft): void {
    try {
      editorDrafts.write(draft);
      this.abandon();
      this.active = draft;
    } catch (_) { appFeedback.show('本机草稿暂存失败，请及时保存或复制当前内容', 'error'); }
  }

  abandon(): void {
    const active = this.active;
    if (active) this.clear(active.scope, active.target);
  }
}

export class NoteEditorDraft {
  editingId: string = '';
  clientId: string = '';
  title: string = '';
  body: string = '';
  insight: string = '';
  sourcesText: string = '';
  tagsText: string = '';
  recordedAt: string = '';
  baseVersion: string = '';
  baseline: string = '';
}
