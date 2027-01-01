import { LogDraftOrigin } from '../../common/storage/LogDraftOrigin';
import { dayHeadingPrefix } from './LogDayBody';
import { DayEntry } from './LogModels';

// Transport and editor readiness remain outside this state.
@Observed
export class LogSession {
  day: DayEntry | undefined = undefined;
  selectedDate: string = '';
  text: string = '';
  baseline: string = '';
  editorInitialText: string = '';
  editorPending: boolean = false;
  baseVersion: string | null = null;

  origin?: LogDraftOrigin;
  submitted?: string;
  reviewMessage: string = '';
  reviewDay?: DayEntry;

  useVersion(day: DayEntry): void {
    this.baseVersion = day.version;
    this.origin = { date: day.date, fileName: day.fileName, exists: day.exists, content: day.content, version: day.version };
    this.submitted = undefined;
    this.reviewMessage = '';
    this.reviewDay = undefined;
  }

  private body(content: string, date: string): string {
    const markdown = content.replace(/\r\n?/g, '\n');
    return markdown.slice(dayHeadingPrefix(markdown, date).length).trimEnd();
  }

  matchesResponse(fileName: string, content: string, text: string): boolean {
    const origin = this.origin;
    if (!origin || !fileName || (origin.exists && fileName !== origin.fileName)) return false;
    const submitted = text.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
    return this.body(content, origin.date) === submitted;
  }

  matches(day: DayEntry, text: string): boolean {
    return day.date === this.origin?.date && day.exists && !!day.version &&
      this.matchesResponse(day.fileName, day.content, text);
  }

  private knownOrigin(origin: LogDraftOrigin, date: string, version: string | null): boolean {
    return origin.date === date && origin.version === version && typeof origin.content === 'string' &&
      origin.exists === !!version && typeof origin.fileName === 'string' && !!origin.fileName;
  }

  difference(day: DayEntry): string {
    const origin = this.origin;
    if (!origin || !this.knownOrigin(origin, day.date, this.baseVersion)) {
      return '这份草稿没有编辑前的记录，无法确认当天内容是否变化。';
    }
    if (origin.exists && !day.exists) return '这篇日志已在别处删除，本机草稿仍可编辑。';
    if (!origin.exists && day.exists) return '这一天已在别处新建日志，本机草稿没有覆盖它。';
    if (origin.fileName !== day.fileName) return '日志所在的文件变了，无法确认草稿对应的版本。';
    if (this.body(origin.content, day.date) !== this.body(day.content, day.date)) {
      return '这篇日志已在别处修改，本机草稿尚未保存。';
    }
    return '';
  }

  instanceChanged(): void {
    this.reviewDay = undefined;
    this.reviewMessage = '工作空间已变化，本机草稿仍保留在原工作空间。请重新连接。';
  }

  unavailable(): void {
    this.reviewDay = undefined;
    this.reviewMessage = '暂时无法确认保存结果，请稍后重新核对。';
  }

  checkSource(): boolean {
    const day = this.reviewDay ?? this.day;
    if (!day) return false;
    this.reviewMessage = this.difference(day);
    if (this.reviewMessage) this.reviewDay = day;
    return !this.reviewMessage;
  }

  compareAfterSave(day: DayEntry, text: string, attemptedVersion: string | null, conflict: boolean, attempt: number): string {
    if (this.matches(day, text)) return 'saved';
    this.reviewDay = day;
    this.reviewMessage = this.difference(day);
    if (conflict && !this.reviewMessage && day.exists && day.version !== attemptedVersion && attempt === 0) return 'retry';
    if (!this.reviewMessage) {
      this.reviewMessage = conflict ? '保存期间文件再次变化，请重新核对后再保存。' : '暂时无法确认保存结果，请稍后重新核对。';
    }
    if (conflict) this.submitted = undefined;
    return 'review';
  }

  restoreDraft(text: string, version: string | null, origin?: LogDraftOrigin, submitted?: string): boolean {
    const day = this.day;
    if (!day) return false;
    this.origin = origin && this.knownOrigin(origin, day.date, version) ? origin : undefined;
    this.baseVersion = version;
    if (!origin && day.exists && day.version && version === day.version) this.useVersion(day);
    this.submitted = typeof submitted === 'string' ? submitted : undefined;
    if (typeof submitted === 'string' && this.matches(day, submitted)) {
      this.useVersion(day);
      if (text === submitted) return false;
    } else {
      this.reviewMessage = this.difference(day);
      this.reviewDay = this.reviewMessage ? day : undefined;
      if (!this.reviewMessage) {
        this.useVersion(day);
        if (text === this.baseline) return false;
      }
    }
    this.resetEditor(text);
    return true;
  }

  commitDocument(day: DayEntry, body: string): void {
    this.day = day;
    this.selectedDate = day.date;
    this.baseline = body;
    this.useVersion(day);
    this.resetEditor(body);
  }

  resetEditor(text: string): void {
    this.text = text;
    this.editorPending = false;
    this.editorInitialText = text;
// SourceEditorSession owns the date key and explicit same-document replacement.
  }

  clearDocument(): void {
    this.day = undefined;
    this.selectedDate = '';
    this.origin = undefined;
    this.submitted = undefined;
    this.reviewMessage = '';
    this.reviewDay = undefined;
  }

  needsDraft(text: string): boolean {
    return text !== this.baseline || this.submitted !== undefined || this.reviewDay !== undefined;
  }

  isDirty(): boolean {
    return this.editorPending || this.needsDraft(this.text);
  }

  acceptSaved(day: DayEntry, text: string): void {
    // A save acknowledges its captured text, not newer typing in this.text.
    this.day = day;
    this.baseline = text;
    this.useVersion(day);
  }
}
