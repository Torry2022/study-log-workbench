import { webview } from '@kit.ArkWeb';
import { apiClient, ApiError } from '../../../common/network/ApiClient';
import { InlineStatus, LoadFailure } from '../../../common/ui/FeedbackStates';
import { ToolbarAction } from '../../../common/ui/ToolbarAction';
import { BackupComparisonTabs, BackupVersionGroup, BackupVersionRow, BackupWindow } from './BackupWindow';
import { BackupPreview, BackupVersion } from '../BackupModels';
import { BackupRepository } from '../BackupRepository';
import { editableDayBodyFromContent, matchesRestoredContent } from '../LogDayBody';
import { DayEntry } from '../LogModels';

class BackupFrameBridge {
  onRendered: (revision: number) => void = () => {};

  rendered(revision: number): void {
    this.onRendered(revision);
  }
}

@Component
export struct BackupPanel {
  @StorageProp('systemTheme') @Watch('themeChanged') private systemTheme: string = 'light';
  @Prop date: string = '';
  onRegisterBack: (back: () => void) => void = () => {};
  @State private comparisonSide: string = 'historical';
  @Prop @Watch('themeChanged') themePreference: string = 'system';
  onClose: () => void = () => {};
  onBeforeRestore: (version: string) => Promise<boolean> = async () => false;
  onRestored: (day: DayEntry) => Promise<void> = async () => {};
  onBusyChange: (busy: boolean) => void = () => {};
  @State private versions: BackupVersion[] = [];
  @State private nextCursor: string | null = null;
  @State private selected: BackupVersion | undefined = undefined;
  @State private preview: BackupPreview | undefined = undefined;
  @State private loading: boolean = true;
  @State private loadingMore: boolean = false;
  @State private previewLoading: boolean = false;
  @State private webContentReady: boolean = false;
  @State private confirming: boolean = false;
  @State private restoring: boolean = false;
  @State private conflict: boolean = false;
  @State private listError: string = '';
  @State private previewError: string = '';
  @State private restoreError: string = '';
  @State private split: boolean = false;
  private repository: BackupRepository = new BackupRepository(apiClient);
  private controller: webview.WebviewController = new webview.WebviewController();
  private frameBridge: BackupFrameBridge = new BackupFrameBridge();
  private webPageReady: boolean = false;
  private lifecycle: number = 0;
  private listRevision: number = 0;
  private previewRevision: number = 0;

  aboutToAppear(): void {
    this.onRegisterBack(() => this.requestBack());
    const lifecycle = ++this.lifecycle;
    this.frameBridge.onRendered = (revision: number) => {
      if (lifecycle === this.lifecycle && revision === this.previewRevision && this.webPageReady) {
        this.webContentReady = true;
      }
    };
    this.loadVersions();
  }

  aboutToDisappear(): void {
    this.onRegisterBack(() => {});
    this.lifecycle++;
    this.listRevision++;
    this.previewRevision++;
    this.onBusyChange(false);
  }

  private busy(): boolean { return this.confirming || this.restoring; }

  private requestBack(): void {
    if (this.busy()) return;
    if (!this.split && this.selected) {
      this.previewRevision++;
      this.selected = undefined;
      this.preview = undefined;
      this.previewLoading = false;
      this.webPageReady = false; this.webContentReady = false; this.previewError = ''; this.restoreError = '';
      return;
    }
    this.onClose();
  }

  private selectComparisonSide(side: string): void {
    this.comparisonSide = side;
    this.controller.runJavaScript(`document.documentElement.dataset.backupSide = ${JSON.stringify(side)};document.documentElement.classList.toggle('single-column',${!this.split})`)
      .catch(() => {});
  }

  private time(value: string): string {
    const instant = Date.parse(value);
    if (Number.isNaN(instant)) return value;
    return new Date(instant + 8 * 60 * 60 * 1000).toISOString().slice(0, 19).replace('T', ' ');
  }

  private versionOrder(version: BackupVersion): string {
    const versions: BackupVersion[] = this.versions;
    const matches = versions.filter((item: BackupVersion) => item.createdAt.slice(0, 19) === version.createdAt.slice(0, 19));
    if (matches.length < 2) return '';
    const index = matches.findIndex((item: BackupVersion) => item.id === version.id);
    return index < 0 ? '' : '第 ' + (index + 1) + ' 份';
  }

  private versionTime(version: BackupVersion): string {
    const order = this.versionOrder(version);
    return this.time(version.createdAt) + (order ? '（' + order + '）' : '');
  }

  private formatSize(bytes: number): string {
    return bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${Math.round(bytes / 1024)} KB` :
      `${(bytes / 1048576).toFixed(1)} MB`;
  }

  private async loadVersions(more: boolean = false): Promise<void> {
    if (more && (!this.nextCursor || this.loadingMore)) return;
    const lifecycle = this.lifecycle;
    const revision = ++this.listRevision;
    const cursor = more ? this.nextCursor || '' : '';
    if (more) this.loadingMore = true;
    else { this.loading = true; this.versions = []; this.nextCursor = null; }
    this.listError = '';
    try {
      const response = await this.repository.list(this.date, cursor);
      if (lifecycle !== this.lifecycle || revision !== this.listRevision) return;
      if (!response.backup || !Array.isArray(response.backup.write)) throw new Error('历史版本列表格式异常');
      this.versions = more ? [...this.versions, ...response.backup.write] : response.backup.write;
      this.nextCursor = response.backup.nextCursor;
    } catch (error) {
      if (lifecycle === this.lifecycle && revision === this.listRevision) {
        this.listError = error instanceof Error ? error.message : '读取历史版本列表失败';
      }
    } finally {
      if (lifecycle === this.lifecycle && revision === this.listRevision) {
        this.loading = false;
        this.loadingMore = false;
      }
    }
  }

  private async selectVersion(version: BackupVersion): Promise<void> {
    if (this.busy()) return;
    if (this.selected?.id === version.id && this.previewLoading) return;
    if (this.selected?.id === version.id && this.preview?.id === version.id &&
      !this.previewLoading && !this.previewError && !this.conflict) return;
    const lifecycle = this.lifecycle;
    const revision = ++this.previewRevision;
    this.selected = version;
    this.comparisonSide = 'historical';
    this.webContentReady = false;
    this.previewLoading = true;
    this.previewError = '';
    this.restoreError = '';
    this.conflict = false;
    try {
      const response = await this.repository.preview(this.date, version.id);
      if (lifecycle !== this.lifecycle || revision !== this.previewRevision) return;
      const preview = response.preview;
      if (!preview || preview.date !== this.date || preview.kind !== 'write' || preview.id !== version.id ||
        typeof preview.currentContent !== 'string' || typeof preview.historicalContent !== 'string' ||
        !/^[a-f0-9]{64}$/.test(preview.backupVersion)) throw new Error('历史版本响应格式异常');
      this.preview = preview;
      await this.renderPreview();
    } catch (error) {
      if (lifecycle === this.lifecycle && revision === this.previewRevision) {
        this.previewError = error instanceof Error ? error.message : '读取历史版本失败';
      }
    } finally {
      if (lifecycle === this.lifecycle && revision === this.previewRevision) this.previewLoading = false;
    }
  }

  private async renderPreview(): Promise<void> {
    if (!this.preview || !this.webPageReady) return;
    const preview = this.preview;
    const revision = this.previewRevision;
    const label = this.selected ? this.versionTime(this.selected) : '';
    try {
      await this.controller.runJavaScript(`document.documentElement.dataset.backupSide = ${JSON.stringify(this.comparisonSide)};document.documentElement.classList.toggle('single-column',${!this.split});window.renderBackup(${JSON.stringify(preview.currentContent)},` +
        `${JSON.stringify(preview.historicalContent)},${this.darkTheme()},${JSON.stringify(label)});` +
        `requestAnimationFrame(() => requestAnimationFrame(() => window.backupFrames.rendered(${revision})));`);
    } catch (_) {
      if (revision === this.previewRevision) this.previewError = '历史版本显示失败，请重新选择版本';
    }
  }

  private darkTheme(): boolean {
    return this.themePreference === 'dark' ||
      (this.themePreference === 'system' && this.systemTheme === 'dark');
  }

  private previewPending(): boolean {
    return this.previewLoading || (this.preview !== undefined && !this.webContentReady);
  }

  private themeChanged(): void {
    if (!this.webPageReady) return;
    this.controller.runJavaScript(`document.documentElement.classList.toggle('dark',${this.darkTheme()})`)
      .catch(() => {});
  }

  private async restore(): Promise<void> {
    const preview = this.preview;
    if (!preview || !this.selected || this.busy() || this.previewLoading || this.previewError ||
      !this.webContentReady || this.conflict || this.matchesCurrent()) return;
    const lifecycle = this.lifecycle;
    const revision = this.previewRevision;
    this.confirming = true;
    this.onBusyChange(true);
    let approved = false;
    try { approved = await this.onBeforeRestore(this.versionTime(this.selected)); }
    catch (error) { this.restoreError = error instanceof Error ? error.message : '无法确认恢复'; }
    if (lifecycle !== this.lifecycle) return;
    this.confirming = false;
    if (!approved || revision !== this.previewRevision || this.preview !== preview) {
      this.onBusyChange(false);
      return;
    }
    this.restoring = true;
    this.restoreError = '';
    let restoredDay: DayEntry | undefined = undefined;
    try {
      try {
        const response = await this.repository.restore({ date: preview.date, kind: 'write', id: preview.id,
          baseVersion: preview.currentVersion, backupVersion: preview.backupVersion });
        if (lifecycle !== this.lifecycle || revision !== this.previewRevision) return;
        if (!response.day || typeof response.day.content !== 'string' ||
          !matchesRestoredContent(response.day, preview.date, preview.historicalContent)) {
          throw new Error('恢复响应格式异常');
        }
        restoredDay = response.day;
      } catch (error) {
        if (lifecycle !== this.lifecycle || revision !== this.previewRevision) return;
        const uncertain = !(error instanceof ApiError) || error.statusCode === 0 ||
          error.statusCode >= 500 || error.code === 'INVALID_RESPONSE';
        let verificationFailed = false;
        // Neither an explicit rejection nor an already matching day proves that our request wrote the backup.
        if (uncertain && editableDayBodyFromContent(preview.currentContent) !== editableDayBodyFromContent(preview.historicalContent)) {
          try {
            const current = await this.repository.day(preview.date);
            if (lifecycle !== this.lifecycle || revision !== this.previewRevision) return;
            if (current.day && matchesRestoredContent(current.day, preview.date, preview.historicalContent)) {
              restoredDay = current.day;
            } else if (current.day && current.day.version !== preview.currentVersion) {
              this.conflict = true;
              this.restoreError = '内容已变化，请重新预览并确认后再恢复。';
              return;
            }
          } catch (_) { verificationFailed = true; }
        }
        if (!restoredDay) {
          this.conflict = uncertain || (error instanceof ApiError && error.statusCode === 409);
          this.restoreError = verificationFailed ? '恢复结果未确认，请检查连接后重试。' :
            uncertain ? '无法确认是否已恢复，请重新预览并核对当前日志。' :
            this.conflict ? '内容已变化，请重新预览并确认后再恢复。' :
            error instanceof Error ? error.message : '恢复失败';
          return;
        }
      }
      if (restoredDay) {
        try { await this.onRestored(restoredDay); }
        catch (_) {
          if (lifecycle === this.lifecycle && revision === this.previewRevision) {
            this.conflict = true;
            this.restoreError = '服务器已恢复，但编辑器同步失败。请刷新日志。';
          }
        }
      }
    } finally {
      if (lifecycle === this.lifecycle) {
        this.restoring = false;
        this.onBusyChange(false);
      }
    }
  }

  private matchesCurrent(): boolean {
    return !!this.preview && this.preview.currentContent === this.preview.historicalContent;
  }

  @Builder
  private versionList() {
    if (this.versions.length > 0) {
      BackupVersionGroup({ title: '保存前版本' }) {
        ForEach(this.versions, (version: BackupVersion) => {
          BackupVersionRow({ timestamp: this.time(version.createdAt), order: this.versionOrder(version),
            sizeLabel: this.formatSize(version.sizeBytes), sidebar: !!this.selected,
            active: this.selected?.id === version.id, busy: this.busy(), onSelect: () => this.selectVersion(version) })
        }, (version: BackupVersion) => version.id)
      }
    } else if (this.nextCursor) {
      Text('这批备份中没有当天的日志').fontSize(13).fontColor($r('app.color.muted'))
    }
    if (this.nextCursor) {
      Button(this.loadingMore ? '正在读取' : this.listError ? '重试更早版本' : '加载更早版本',
        { type: ButtonType.Normal }).height(44).width('100%')
        .fontSize(13).fontColor($r('app.color.body')).backgroundColor($r('app.color.surface_soft'))
        .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
        .enabled(!this.loadingMore && !this.busy()).onClick(() => this.loadVersions(true))
    }
  }

  @Builder
  private loadingPreview() {
    Column({ space: 8 }) {
      LoadingProgress().width(22).height(22).color($r('app.color.primary'))
      Text('正在读取历史日志').fontSize(13).fontColor($r('app.color.muted'))
    }.width('100%').height('100%').justifyContent(FlexAlign.Center).padding(16)
  }

  @Builder
  private comparison() {
    Column() {
      if (this.previewLoading && !this.preview) {
        Column() { this.loadingPreview() }
          .width('100%').layoutWeight(1).justifyContent(FlexAlign.Center)
      } else if (this.previewError && !this.preview) {
        LoadFailure({ title: '历史版本读取失败', message: this.previewError,
          onRetry: () => { if (this.selected) this.selectVersion(this.selected); } })
      } else if (this.preview) {
        if (!this.split && this.selected) {
          BackupComparisonTabs({ version: this.versionTime(this.selected), comparisonSide: this.comparisonSide,
            onChoose: (side: string) => this.selectComparisonSide(side) })
        }
        Stack() {
          Web({ src: $rawfile('editor/backup.html'), controller: this.controller, renderMode: RenderMode.SYNC_RENDER })
            .id('backup_comparison_web').width('100%').height('100%')
            .opacity(this.webContentReady ? 1 : 0)
            .javaScriptAccess(true).domStorageAccess(false).onlineImageAccess(false)
            .javaScriptProxy({ object: this.frameBridge, name: 'backupFrames', methodList: ['rendered'], controller: this.controller })
            .backgroundColor($r('app.color.canvas')).monopolizeEvents(true)
            .onOverrideUrlLoading(() => true)
            .onPageBegin(() => { this.webPageReady = false; this.webContentReady = false; })
            .onPageEnd(() => { this.webPageReady = true; this.renderPreview(); })
          if (this.previewError) {
            Column() {
              LoadFailure({ title: '历史版本读取失败', message: this.previewError,
                onRetry: () => { if (this.selected) this.selectVersion(this.selected); } })
            }.width('100%').height('100%').backgroundColor($r('app.color.canvas')).zIndex(1)
          } else if (this.previewPending()) {
            Column() { this.loadingPreview() }
              .width('100%').height('100%').backgroundColor($r('app.color.canvas')).zIndex(1)
          }
        }.width('100%').layoutWeight(1).backgroundColor($r('app.color.canvas'))
        if (this.restoreError) {
          InlineStatus({ text: this.restoreError, error: true })
        }
        Flex({ direction: FlexDirection.Row,
          wrap: this.split ? FlexWrap.NoWrap : FlexWrap.Wrap,
          justifyContent: FlexAlign.End, alignItems: ItemAlign.Center }) {
          Text(this.matchesCurrent() ? '此版本与当前已保存的内容相同，无需恢复。' :
            this.conflict ? '重新预览只会更新对比内容，不会修改日志。' : '只恢复 ' + this.date + ' 的日志，恢复前会备份当前内容。')
            .fontSize(12).fontColor($r('app.color.muted'))
            .width(this.split ? undefined : '100%')
            .layoutWeight(this.split ? 1 : 0)
            .margin(this.split ? { right: 16 } : { bottom: this.matchesCurrent() ? 0 : 12 })
          if (this.conflict) {
            Button('重新预览', { type: ButtonType.Normal }).fontSize(13)
              .fontColor($r('app.color.body')).backgroundColor($r('app.color.canvas'))
              .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
              .onClick(() => { if (this.selected) this.selectVersion(this.selected); })
          } else if (!this.matchesCurrent()) {
            ToolbarAction({ label: this.restoring ? '恢复中' : '恢复此版本',
              icon: $r('app.media.archive_restore'), primary: true, busy: this.restoring,
              available: this.webContentReady && !this.previewLoading && !this.previewError && !this.busy(),
              onAction: () => this.restore() })
          }
        }.id('backup_restore_footer').width('100%').flexShrink(0)
          .padding({ left: 16, right: 16, top: 12, bottom: 12 })
          .backgroundColor($r('app.color.surface_soft'))
          .border({ width: { top: 1 }, color: $r('app.color.hairline') })
      }
    }.width('100%').height('100%')
  }

  build() {
    BackupWindow({
      date: this.date, comparing: !!this.selected, split: $split, loading: this.loading,
      busy: this.busy(), empty: this.versions.length === 0 && !this.nextCursor,
      listError: this.versions.length || this.nextCursor ? '' : this.listError,
      onRetry: () => this.loadVersions(),
      onLayoutChange: () => { if (this.webPageReady && this.preview) this.selectComparisonSide(this.comparisonSide); },
      onBack: () => this.requestBack(), onClose: this.onClose,
      versions: (): void => this.versionList(), comparison: (): void => this.comparison()
    })
  }
}
