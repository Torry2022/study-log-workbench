import { ApiError } from '../../common/network/ApiClient';
import { EditorSnapshot } from '../../common/editor/SourceEditor';
import { DayEntry } from './LogModels';
import { matchesSubmittedDay } from './LogDayBody';
import { LogSession } from './LogSession';
import { LogReadRepository } from './LogReadRepository';
import { LogWriteRepository } from './LogWriteRepository';

export interface LogDocumentView {
  locked: () => boolean;
  lifecycle: () => number;
  flushEditor: () => Promise<EditorSnapshot>;
  locateError: (submitted: EditorSnapshot, line: number) => void;
  draftChanged: () => void;
  saved: (day: DayEntry, text: string, date: string) => void;
  notice: (message: string) => void;
  beforeRead: () => void;
  beforeChange: () => Promise<void>;
  readingStarted: () => void;
  confirmTarget?: (day: DayEntry) => Promise<boolean> | undefined;
  installed: (day: DayEntry, date: string, heading: string, headingIndex: number) => void;
  failed: (date: string, heading: string, headingIndex: number, error: Error) => void;
  readFinished: (date: string, revision: number, lifecycle: number) => void;
}

// Original LogDocumentController boundary, adapted to the public versioned write contract.
// Editor commands and UI feedback stay in the view; the transaction owns no ArkUI component.
@Observed
export class LogDocumentController {
  saving: boolean = false;
  dayRequestLoading: boolean = false;
  dayLoadRevision: number = 0;
  private view?: LogDocumentView;
  private session: LogSession;
  private reads: LogReadRepository;
  private writes: LogWriteRepository;

  constructor(session: LogSession, reads: LogReadRepository, writes: LogWriteRepository) {
    this.session = session;
    this.reads = reads;
    this.writes = writes;
  }

  bind(view: LogDocumentView): void { this.view = view; }
  dispose(): void { this.view = undefined; this.dayLoadRevision++; this.saving = false; this.dayRequestLoading = false; }

  async loadDay(date: string, heading: string = '', headingIndex: number = -1): Promise<void> {
    const view = this.view;
    if (!view) return;
    view.beforeRead();
    const lifecycle = view.lifecycle();
    const revision = ++this.dayLoadRevision;
    const before = this.session.text;
    await view.beforeChange();
    if (this.view !== view || lifecycle !== view.lifecycle() || revision !== this.dayLoadRevision) return;
    this.dayRequestLoading = true;
    view.readingStarted();
    try {
      const response = await this.reads.day(date);
      if (this.view !== view || lifecycle !== view.lifecycle() || revision !== this.dayLoadRevision) return;
      if (!response.day || response.day.date !== date || typeof response.day.content !== 'string') {
        throw new Error('日志响应格式异常');
      }
      const decision = view.confirmTarget?.(response.day);
      if (decision && !await decision) return;
      if (this.view !== view || lifecycle !== view.lifecycle() || revision !== this.dayLoadRevision) return;
      if (this.session.text !== before || this.session.editorPending) {
        throw new Error('读取期间内容有改动，当前草稿已保留');
      }
      view.installed(response.day, date, heading, headingIndex);
    } catch (error) {
      if (this.view === view && lifecycle === view.lifecycle() && revision === this.dayLoadRevision) {
        view.failed(date, heading, headingIndex, error as Error);
      }
    } finally {
      if (this.view === view && lifecycle === view.lifecycle() && revision === this.dayLoadRevision) {
        this.dayRequestLoading = false;
        view.readFinished(date, revision, lifecycle);
      }
    }
  }

  async save(): Promise<void> {
    const view = this.view;
    if (!view || !this.session.day || this.saving || view.locked()) return;
    const lifecycle = view.lifecycle();
    const revision = this.dayLoadRevision;
    const date = this.session.day.date;
    this.saving = true;
    view.notice('');
    const original = this.session.day;
    const current = (): boolean => this.view === view && lifecycle === view.lifecycle() &&
      revision === this.dayLoadRevision && this.session.day === original;
    try {
      const snapshot = await view.flushEditor();
      if (snapshot.documentKey !== date || this.view !== view || lifecycle !== view.lifecycle() || revision !== this.dayLoadRevision) return;
      this.session.text = snapshot.text;
      this.session.editorPending = false;
      view.draftChanged();
      if (!this.session.isDirty()) return;
      if (this.session.baseVersion !== this.session.day.version) {
        view.notice('恢复的草稿基于旧版本，服务器内容已变化。请复制草稿并刷新核对，未覆盖服务器。');
        return;
      }
      let version = original.version;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const response = await this.writes.save({ date, content: snapshot.text, baseVersion: version });
          if (!current()) return;
          if (!response.day || response.day.date !== date || !response.day.exists || !response.day.version ||
            typeof response.day.content !== 'string') throw new Error('保存响应格式异常');
          view.saved(response.day, snapshot.text, date);
          return;
        } catch (error) {
          if (!current()) return;
          const conflict = error instanceof ApiError && error.statusCode === 409;
          if (error instanceof ApiError && error.statusCode === 400 && error.line !== undefined &&
            !this.session.editorPending && this.session.text === snapshot.text && !view.locked()) {
            view.locateError(snapshot, error.line);
          }
          if (error instanceof ApiError && !conflict && error.statusCode > 0 && error.statusCode < 500 &&
            error.code !== 'INVALID_RESPONSE') throw error;
          const latest = (await this.reads.day(date)).day;
          if (!current()) return;
          if (!latest || latest.date !== date || typeof latest.content !== 'string') throw new Error('无法确认保存结果，当前草稿已保留');
          if (matchesSubmittedDay(latest, snapshot.text)) {
            view.saved(latest, snapshot.text, date);
            return;
          }
          if (conflict && attempt === 0 && original.exists && latest.exists && latest.version &&
            latest.version !== version && original.fileName === latest.fileName && original.content === latest.content) {
            version = latest.version;
            continue;
          }
          view.notice(conflict || latest.version !== original.version ?
            '日志已在别处修改，未覆盖原文。请复制当前草稿后刷新核对。' :
            '无法确认保存结果，当前草稿已保留，请重试');
          return;
        }
      }
    } catch (error) {
      if (current()) view.notice(error instanceof Error ? error.message : '保存失败，请重试');
    } finally {
      if (this.view === view && lifecycle === view.lifecycle() && revision === this.dayLoadRevision) this.saving = false;
    }
  }

}
