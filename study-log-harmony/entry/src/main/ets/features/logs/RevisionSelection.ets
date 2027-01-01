import { dayHeadingPrefix } from './LogDayBody';
import { DayEntry } from './LogModels';
import { LogSession } from './LogSession';

export function revisionBody(raw: string, date: string): string {
  const text = raw.replace(/\r\n?/g, '\n');
  return text.slice(dayHeadingPrefix(text, date).length).trimEnd();
}

export class RevisionSelection {
  text: string;
  local: string;
  date: string;
  saved: string;
  version: string | null | undefined;
  fileName: string | undefined;
  exists: boolean | undefined;
  instanceId: string | undefined;
  conflict: boolean;

  constructor(text: string, local: string, date: string, saved: string,
    version: string | null | undefined, fileName: string | undefined, exists: boolean | undefined,
    instanceId: string | undefined, conflict: boolean) {
    this.text = text;
    this.local = local;
    this.date = date;
    this.saved = saved;
    this.version = version;
    this.fileName = fileName;
    this.exists = exists;
    this.instanceId = instanceId;
    this.conflict = conflict;
  }

  verify(session: LogSession, latest: DayEntry): void {
    if (!session.day || session.selectedDate !== this.date || session.text !== this.local || session.editorPending ||
      session.submitted !== undefined) throw new Error('本机草稿已变化或保存结果未确认，请重新核对。');
    if (!latest || latest.date !== this.date || !latest.fileName || latest.exists !== !!latest.version ||
      latest.instanceId !== session.day.instanceId || (this.instanceId !== undefined && this.instanceId !== latest.instanceId) ||
      (this.version !== undefined && this.version !== latest.version) ||
      (this.fileName !== undefined && this.fileName !== latest.fileName) ||
      (this.exists !== undefined && this.exists !== latest.exists) ||
      revisionBody(latest.content, this.date) !== revisionBody(this.saved, this.date)) {
      throw new Error('已保存的内容有变化。预览仍在，请复制手改后重新核对。');
    }
    if (!this.conflict && session.isDirty() && session.difference(latest)) {
      throw new Error('草稿与已保存的内容有冲突，请先返回编辑区核对修改。');
    }
  }
}

export class RevisionBridge {
  onRendered: (revision: number) => void = () => {};
  onModified: (revision: number, dirty: boolean, previewing: boolean) => void = () => {};
  onApply: (revision: number, text: string) => void = () => {};

  rendered(revision: number): void { this.onRendered(revision); }
  modified(revision: number, dirty: boolean, previewing: boolean): void {
    this.onModified(revision, dirty, previewing);
  }
  apply(revision: number, text: string): void { this.onApply(revision, text); }
}

export function leaveRevision(dirty: boolean, proceed: () => void): void {
  if (!dirty) { proceed(); return; }
  AlertDialog.show({ title: '放弃本次核对？', message: '选取和预览中的手改尚未带回，原编辑稿不变。',
    primaryButton: { value: '继续核对', action: () => {} },
    secondaryButton: { value: '放弃核对', action: proceed } });
}
