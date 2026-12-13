import { editorDrafts, EditorDraft, EditorDraftCapture } from '../../common/storage/EditorDraftStore';
import { AppModalFrame } from '../../common/ui/AppModalFrame';
import { ContentRefresh } from '../../common/ui/ContentRefresh';
import { appFeedback, FeedbackTone } from '../../common/ui/AppFeedback';
import { MODULE_HEADER_LEFT_INSET } from '../../common/ui/WorkspaceChrome';
import { iconTint } from '../../common/ui/IconTint';
import { BackToTopControl } from '../../common/ui/BackToTopControl';
import { EmptyState, InlineStatus, LoadFailure } from '../../common/ui/FeedbackStates';
import { ModulePageTitle, ModuleLogButton, SearchPageHeader } from '../../common/ui/WorkspaceChrome';
import { SearchField } from '../../common/ui/FormControls';
import { common } from '@kit.AbilityKit';
import { saveExport } from '../../common/files/DocumentExport';
import { apiClient } from '../../common/network/ApiClient';
import { activeInstance } from '../../common/network/InstanceConfig';
import { NoteEditorFields } from './components/NoteEditorFields';
import { NoteCandidateExtractor } from './components/NoteCandidateExtractor';
import { NoteRecordedAt } from './components/NoteRecordedAt';
import { NoteMarkdownText } from './components/NoteMarkdownText';
import { ToolbarAction } from '../../common/ui/ToolbarAction';
import { toolbarActionsWidth } from '../../common/ui/ToolbarLayout';
import { floatingSurfaceTransition, ResultChangeGate } from '../../common/ui/WorkspaceMotion';
import { ResultSurfaceController, ResultSurfaceCover } from '../../common/ui/ResultSurface';
import { ContentLoadingState } from '../../common/ui/ContentLoadingState';
import { LoadingHintAnchor, LoadingHintPlacement } from '../../common/ui/LoadingHintAnchor';
import { WorkspaceBreakpoint, READING_MAX_WIDTH } from '../../common/AppConfig';
import { workspaceSerifFamily } from '../../common/ui/Typography';
import { StudyNote, StudyNoteFacet } from './NoteModels';
import { NoteEditorSession } from './NoteEditorSession';
import { PreservedNoteDraft } from './NoteDraftStore';
import { NotesController } from './NotesController';
import { beijingNoteTimestamp } from './NoteTime';

@Component
export struct NotesPage {
  @StorageProp('pref_readingScale') private readingScale: number = 1;
  @Prop @Watch('topRequested') topRevision: number = 0;
  @Prop workspaceActive: boolean = true;

  private topRequested(): void {
    if (this.topRevision > 0 && !this.noteEditor.editing && !this.extracting) this.scrollToTop();
  }
  onLoadingHintChange: (placement: LoadingHintPlacement) => void = () => {};
  @State private toolbarLabels: boolean = false;
  @State private headerWidth: number = 0;
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @Prop @Watch('navigationFilterChanged') navigationYear: string = 'all';
  @Prop @Watch('navigationFilterChanged') navigationTag: string = 'all';
  @Prop @Watch('navigationNewRevisionChanged') navigationNewRevision: number = 0;
  @Prop @Watch('discardRequested') discardRevision: number = 0;
  @Prop searchRevision: number = 0;
  @Prop @Watch('saveRequested') saveRevision: number = 0;
  @Prop @Watch('refreshRevisionChanged') refreshRevision: number = 0;
  onNavigationDataChange: (years: StudyNoteFacet[], tags: StudyNoteFacet[], total: number) => void = () => {};
  onScrollStateChange: (scrolled: boolean) => void = () => {};
  onOpenLog: () => void = () => {};
  onOpenAiSettings: () => void = () => {};
  onEditorBusyChange: (busy: boolean) => void = () => {};
  private extractorBack: () => void = () => {};
  onDirtyChange: (dirty: boolean) => void = () => {};
  onInternalLink: (date: string, heading: string) => void = () => {};
  @State private visibleNotes: StudyNote[] = [];
  @State private query: string = '';
  @State private resultSurface: ResultSurfaceController = new ResultSurfaceController();
  @State private imageUploading: boolean = false;
  @State private extracting: boolean = false;
  @State private extractRevision: number = 0;
  @State private highlightedNoteId: string = '';
  @State private scrollOffset: number = 0;
  @State private scrollProgress: number = 0;
  @State private noteViewportHeight: number = 0;
  @State private topToolsHeight: number = 0;
  @State private listHeaderHeight: number = 0;
  private noteScroller: Scroller = new Scroller();
  private resultChanges: ResultChangeGate = new ResultChangeGate();
  private editorScroller: Scroller = new Scroller();
  private editorScrollOffset: number = 0;
  private editorUserScrolling: boolean = false;
  private noteHeights: Map<string, number> = new Map<string, number>();

  @State private noteEditor: NoteEditorSession = new NoteEditorSession();
  @State private data: NotesController = new NotesController(apiClient, this.noteEditor, {
    blocked: () => false,
    uploading: () => this.imageUploading,
    navigationChanged: (years, tags, total) => this.onNavigationDataChange(years, tags, total),
    loaded: () => this.applyFilter(),
    success: (message) => { this.showToast(message); this.reportDirty(); },
    failure: (message) => this.showToast(message, 'error')
  });

  private isLargeWorkspace(): boolean {
    return this.workspaceBreakpoint === WorkspaceBreakpoint.LARGE ||
      this.workspaceBreakpoint === WorkspaceBreakpoint.EXTRA_LARGE;
  }

  private scrollToTop(): void {
    this.noteScroller.scrollToIndex(0, true, ScrollAlign.START);
  }

  private updateNoteScrollProgress(): void {
    this.scrollOffset = Math.max(0, this.noteScroller.currentOffset().yOffset);
    let measuredHeight = 0;
    let measuredCount = 0;
    this.visibleNotes.forEach((note: StudyNote) => {
      const height = this.noteHeights.get(note.id) || 0;
      if (height > 0) {
        measuredHeight += height;
        measuredCount += 1;
      }
    });
    const averageHeight = measuredCount > 0 ? measuredHeight / measuredCount : this.noteViewportHeight;
    const estimatedContentHeight = this.topToolsHeight + measuredHeight +
      averageHeight * (this.visibleNotes.length - measuredCount);
    const scrollableHeight = Math.max(1, estimatedContentHeight - this.noteViewportHeight);
    this.scrollProgress = Math.min(1, Math.max(0, this.scrollOffset / scrollableHeight));
    this.onScrollStateChange(this.topToolsHeight > 0 && this.scrollOffset >= this.topToolsHeight - 0.5);
  }

  aboutToAppear(): void {
    this.draftNamespace = activeInstance.namespace;
    this.refreshNewNoteDrafts();
    this.onPrepareConnection(() => this.preserveConnectionDraft());
    this.recoverEditorDraft();
    this.load();
  }

  private navigationFilterChanged(): void {
    this.applyFilter();
  }

  private navigationNewRevisionChanged(): void {
    if (this.navigationNewRevision <= 0 || this.extracting || this.data.saving || this.imageUploading) return;
    if (!this.noteEditor.editing || this.editorValue() === this.noteEditor.baseline) {
      this.startNew();
      return;
    }
    AlertDialog.show({
      message: '当前随记尚未保存，确认新建吗？',
      primaryButton: { value: '继续编辑', action: () => {} },
      secondaryButton: {
        value: '放弃并新建',
        fontColor: $r('app.color.error'),
        action: () => this.startNew()
      }
    });
  }


  private async load(): Promise<void> { await this.data.load(); }

  private refreshRevisionChanged(): void {
    if (this.refreshRevision > 0) this.load();
  }

  private applyFilter(): void {
    const visible = this.data.filtered(this.navigationYear, this.navigationTag, this.query);
    const key = visible.map((note: StudyNote) => note.id).join('|');
    if (this.data.loading) {
      this.resultSurface.clear();
      this.visibleNotes = visible;
      this.resultChanges.reset(key);
    }
    else this.resultChanges.update(key, (isCurrent: () => boolean) => {
      this.resultSurface.replace(this.getUIContext(), 'notes_result_surface', () => {
        this.visibleNotes = visible;
        if (visible.length > 0) this.noteScroller.scrollToIndex(0, false, ScrollAlign.START);
        this.scrollOffset = 0;
        this.scrollProgress = 0;
        this.onScrollStateChange(false);
      }, isCurrent);
    });
    if (key === this.visibleNotes.map((note: StudyNote) => note.id).join('|')) this.visibleNotes = visible;
  }

  aboutToDisappear(): void {
    editorDrafts.flush();
    this.data.dispose();
    this.noteEditor.revision += 1;
    this.resultChanges.reset('');
    this.resultSurface.clear();
  }

  private localTimestamp(): string {
    return beijingNoteTimestamp();
  }

  onPrepareConnection: (prepare: () => void) => void = () => {};
  private draftNamespace: string = '';

  private preserveConnectionDraft(): void {
    if (activeInstance.namespace !== this.draftNamespace) throw new Error('工作台已变化，请重试');
    if (this.data.saving || this.imageUploading || this.extracting) throw new Error('随记操作正在进行，请稍候');
    if (this.noteEditor.editing && this.editorValue() !== this.noteEditor.baseline) {
      editorDrafts.write(this.recoverySnapshot());
      editorDrafts.flush();
    }
  }

  private startNew(): void {
    this.editingNewDraft = false;
    this.noteEditor.startNew(this.localTimestamp());
    this.reportDirty();
    this.data.errorMessage = '';
    this.editorScrollOffset = 0;
    const revision = this.noteEditor.revision;
    setTimeout((): void => {
      if (revision === this.noteEditor.revision) this.editorScroller.scrollTo({ xOffset: 0, yOffset: 0 });
    }, 0);
  }

  private startEdit(note: StudyNote): void {
    if (!this.noteEditor.editing) {
      const saved = editorDrafts.find(this.draftNamespace, 'note', note.id);
      if (saved) { this.restoreSavedNote(saved); return; }
    }
    this.editingNewDraft = false;
    this.noteEditor.startEdit(note);
    this.reportDirty();
    this.data.errorMessage = '';
    this.editorScrollOffset = 0;
    const revision = this.noteEditor.revision;
    setTimeout((): void => {
      if (revision === this.noteEditor.revision) this.editorScroller.scrollTo({ xOffset: 0, yOffset: 0 });
    }, 0);
  }



  private async save(): Promise<void> { await this.data.save(); }

  private saveRequested(): void {
    if (this.saveRevision > 0 && this.noteEditor.editing && !this.data.saving && !this.imageUploading) this.save();
  }

  private confirmDelete(note: StudyNote): void {
    if (this.data.deletingId) return;
    const generation = this.data.generation();
    AlertDialog.show({
      message: `确认删除随记“${note.displayTitle}”吗？删除后可从服务器写入前备份中恢复。`,
      primaryButton: { value: '取消', action: () => {} },
      secondaryButton: {
        value: '删除',
        fontColor: $r('app.color.error'),
        action: () => { if (generation === this.data.generation()) this.deleteNote(note); }
      }
    });
  }

  private async deleteNote(note: StudyNote): Promise<void> { await this.data.deleteNote(note); }

  private showToast(message: string, tone: FeedbackTone = 'success'): void {
    appFeedback.show(message, tone);
  }

  private editorValue(): string { return this.noteEditor.value(); }

  private requestSecondaryBack(): void {
    if (this.noteEditor.editing) this.closeEditor();
    else if (this.extracting) this.extractorBack();
  }

  private closeEditor(): void {
    if (this.data.saving || this.imageUploading) return;
    this.getUIContext().getFocusController().clearFocus();
    if (this.editorValue() === this.noteEditor.baseline) {
      this.noteEditor.editing = false;
      this.reportDirty();
      return;
    }
    AlertDialog.show({
      message: '随记尚未保存，确定放弃修改吗？',
      primaryButton: { value: '继续编辑', action: () => {} },
      secondaryButton: { value: '放弃修改', fontColor: $r('app.color.error'), action: () => {
        this.noteEditor.editing = false;
        this.reportDirty();
      } }
    });
  }

  private changeField(field: string, value: string): void {
    if (field === 'title') this.noteEditor.title = value;
    else if (field === 'body') this.noteEditor.body = value;
    else if (field === 'insight') this.noteEditor.insight = value;
    else if (field === 'sourcesText') this.noteEditor.sourcesText = value;
    else if (field === 'tagsText') this.noteEditor.tagsText = value;
    else if (field === 'recordedAt') this.noteEditor.recordedAt = value;
    this.reportDirty();
  }

  private discardRequested(): void {
    this.noteEditor.editing = false;
    this.reportDirty();
  }

  @StorageProp('editorNoteRecovery') @Watch('recoverEditorDraft') private recoveryValue: string = '';
  private recoveryCapture: EditorDraftCapture = new EditorDraftCapture();
  @StorageProp('editorNoteDraftRevision') @Watch('refreshNewNoteDrafts') private noteDraftRevision: number = 0;
  @State private newNoteDrafts: EditorDraft[] = [];
  @State private editingNewDraft: boolean = false;

  private refreshNewNoteDrafts(): void {
    const scope = this.draftNamespace;
    if (!scope) return;
    try {
      this.newNoteDrafts = editorDrafts.list(scope).filter((draft: EditorDraft) => draft.kind === 'note' && !draft.baseVersion);
    } catch (_) {
      this.newNoteDrafts = [];
    }
  }

  private recoverySnapshot(): EditorDraft {
    const draft = this.noteEditor.draft(this.draftNamespace);
    return { scope: this.draftNamespace, kind: 'note', target: draft.editingId || draft.clientId,
      label: draft.title.trim() || (draft.editingId ? '随记' : '新随记'), body: JSON.stringify(draft),
      baseVersion: draft.baseVersion, updatedAt: Date.now() };
  }

  private recoverEditorDraft(): void {
    if (!this.recoveryValue || !this.draftNamespace) return;
    try {
      const offered = JSON.parse(this.recoveryValue) as EditorDraft;
      AppStorage.setOrCreate<string>('editorNoteRecovery', '');
      this.restoreSavedNote(offered);
    } catch (_) { this.showToast('无法读取这份随记草稿', 'error'); }
  }

  private restoreSavedNote(offered: EditorDraft): void {
    if (this.noteEditor.editing) return;
    try {
      const draft = JSON.parse(offered.body) as PreservedNoteDraft;
      if (offered.scope !== this.draftNamespace || draft.namespace !== this.draftNamespace ||
        (draft.editingId || draft.clientId) !== offered.target) return;
      this.editingNewDraft = !draft.editingId;
      this.noteEditor.restore(draft);
      this.editorScrollOffset = 0;
      const note = this.data.notes.find((item: StudyNote) => item.id === draft.editingId);
      this.data.errorMessage = note && note.version !== draft.baseVersion ?
        '服务器上的随记已变化，请核对后再处理草稿' : '';
      this.reportDirty();
    } catch (_) { this.showToast('无法读取这份随记草稿', 'error'); }
  }

  private reportDirty(): void {
    const dirty = this.noteEditor.editing && this.editorValue() !== this.noteEditor.baseline;
    if (!dirty) this.recoveryCapture.abandon();
    else this.recoveryCapture.update(this.recoverySnapshot());
    this.onDirtyChange(dirty);
  }

  @Builder
  private editor() {
    Column() {
      if (this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT) {
        SearchPageHeader({ title: this.noteEditor.editingId ? '编辑随记' : this.editingNewDraft ? '编辑随记草稿' : '新建随记',
          backLabel: '返回随记', backId: 'note_editor_back',
          backAvailable: !this.data.saving && !this.imageUploading, onBack: () => this.closeEditor() })
      }
      Column({ space: 8 }) {
        if (this.workspaceBreakpoint !== WorkspaceBreakpoint.COMPACT) {
          Row({ space: 12 }) {
            ToolbarAction({ label: '返回随记', useSymbol: true, symbol: $r('sys.symbol.chevron_backward'),
              showLabel: false, available: !this.data.saving && !this.imageUploading, onAction: () => this.closeEditor() }).id('note_editor_back')
            Column({ space: 1 }) {
              Text(this.noteEditor.editingId ? '编辑随记' : this.editingNewDraft ? '编辑随记草稿' : '新建随记')
                .fontSize(16).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
            }.alignItems(HorizontalAlign.Start).layoutWeight(1)
            NoteRecordedAt({ value: this.noteEditor.recordedAt, editable: !this.data.saving && !this.imageUploading,
              onChange: (value: string) => this.changeField('recordedAt', value) })
          }
          .width('100%').height(40)
        } else {
          NoteRecordedAt({ value: this.noteEditor.recordedAt, editable: !this.data.saving && !this.imageUploading,
            onChange: (value: string) => this.changeField('recordedAt', value) })
        }
      }
      .width('100%').padding({ top: 10, bottom: 10,
        left: this.isLargeWorkspace() ? 24 : 16, right: this.isLargeWorkspace() ? 24 : 16 })
      .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })

      InlineStatus({ text: this.data.errorMessage, error: true })

      Scroll(this.editorScroller) {
        Column({ space: 16 }) {
          NoteEditorFields({ title: this.noteEditor.title, body: this.noteEditor.body, insight: this.noteEditor.insight,
            sourcesText: this.noteEditor.sourcesText, tagsText: this.noteEditor.tagsText, editable: !this.data.saving,
            recordedAt: this.noteEditor.recordedAt, tagOptions: this.data.availableTags, markdownTools: true,
            onUploadBusyChange: (busy: boolean) => { this.imageUploading = busy; this.onEditorBusyChange(busy); },
            bodyHeight: 224,
            onFieldChange: (field: string, value: string) => this.changeField(field, value) })
        }.width('100%').padding(this.isLargeWorkspace() ? 24 : 16)
      }
      .id('note_editor_scroll').layoutWeight(1).width('100%').scrollBar(BarState.Auto).align(Alignment.TopStart)
      .initialOffset({ xOffset: 0, yOffset: this.editorScrollOffset })
      .onScrollStart(() => this.editorUserScrolling = true)
      .onScroll(() => {
        if (this.editorUserScrolling) {
          this.editorScrollOffset = Math.max(0, this.editorScroller.currentOffset().yOffset);
        }
      })
      .onScrollStop(() => {
        if (this.editorUserScrolling) {
          this.editorScrollOffset = Math.max(0, this.editorScroller.currentOffset().yOffset);
          this.editorUserScrolling = false;
        }
      })
      .onAreaChange((oldArea: Area, newArea: Area) => {
        if (Number(oldArea.width) <= 0 ||
          Number(oldArea.width) === Number(newArea.width)) return;
        const restoreOffset = this.editorScrollOffset;
        if (restoreOffset <= 0) return;
        setTimeout((): void => {
          this.editorScroller.scrollTo({ xOffset: 0, yOffset: restoreOffset });
          this.editorScrollOffset = restoreOffset;
        }, 0);
      })
      this.editorActions()
    }
    .width('100%').height('100%').backgroundColor($r('app.color.canvas'))
  }

  @Builder
  private editorActions() {
    Row({ space: 8 }) {
      Blank().layoutWeight(1)
      ToolbarAction({ label: '取消', useSymbol: true, symbol: $r('sys.symbol.xmark'),
        available: !this.data.saving && !this.imageUploading, onAction: () => this.closeEditor() })
      ToolbarAction({ label: '保存随记', icon: $r('app.media.save'), primary: true, busy: this.data.saving,
        available: this.noteEditor.body.trim().length > 0 && !this.imageUploading,
        disabledReason: '请先填写正文', onAction: () => this.save() }).id('note_save')
    }.id('note_editor_actions').width('100%')
      .padding({ left: this.isLargeWorkspace() ? 24 : 16, right: this.isLargeWorkspace() ? 24 : 16,
        top: 10, bottom: 10 }).flexShrink(0)
  }

  @Builder
  private noteItem(note: StudyNote) {
    Column({ space: 10 }) {
      Row({ space: 8 }) {
        Column({ space: 4 }) {
          Text(note.displayTitle).fontFamily(workspaceSerifFamily(this.workspaceBreakpoint)).fontSize(22 * this.readingScale)
            .copyOption(CopyOptions.LocalDevice).id(`note_title_${note.id}`)
            .fontWeight(600).fontColor($r('app.color.ink'))
            .lineHeight(28.6 * this.readingScale).width('100%')
          Text(note.recordedAt.replace('T', ' ').slice(0, 16)).fontSize(12).fontColor($r('app.color.muted'))
        }.alignItems(HorizontalAlign.Start).layoutWeight(1)
        if (this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT) {
          Button('编辑', { type: ButtonType.Normal })
            .id(`note_edit_${note.id}`)
            .width(46).height(36).padding(0).fontSize(12)
            .fontColor($r('app.color.body')).backgroundColor($r('app.color.surface_soft'))
            .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6).clip(true)
            .onClick(() => this.startEdit(note))
        } else {
          Row({ space: 8 }) {
            Button('编辑', { type: ButtonType.Normal })
              .id(`note_edit_${note.id}`)
              .width(46).height(36).padding(0).fontSize(12)
              .fontColor($r('app.color.body')).backgroundColor($r('app.color.surface_soft'))
              .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6).clip(true)
              .onClick(() => this.startEdit(note))
            Button({ type: ButtonType.Normal }) {
              Image($r('app.media.trash_2')).width(16).height(16).colorFilter(iconTint($r('app.color.error')))
            }
            .width(36).height(36).padding(0)
            .backgroundColor($r('app.color.error_surface'))
            .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(6).clip(true)
            .enabled(!this.data.deletingId)
            .onClick(() => this.confirmDelete(note))
            .accessibilityText(`删除随记：${note.displayTitle}`)
          }
        }
      }.alignItems(VerticalAlign.Top)
      NoteMarkdownText({ content: note.body, onInternalLink: this.onInternalLink })
      if (note.insight) {
        Column({ space: 5 }) {
          Text('个人理解').fontSize(12).fontWeight(FontWeight.Medium).fontColor($r('app.color.muted')).width('100%')
          NoteMarkdownText({ content: note.insight, lineHeight: 24, onInternalLink: this.onInternalLink })
        }
        .padding(12).width('100%').alignItems(HorizontalAlign.Start)
        .backgroundColor($r('app.color.surface_soft'))
        .border({ width: { left: 3 }, color: $r('app.color.primary') })
      }
      if (note.sources.length > 0) {
        Text('来源　 •  ' + note.sources.join('　 •  '))
          .copyOption(CopyOptions.LocalDevice)
          .fontSize(12 * this.readingScale).lineHeight(20 * this.readingScale).fontColor($r('app.color.muted')).width('100%')
      }
      if (note.tags.length > 0) {
        Flex({ wrap: FlexWrap.Wrap }) {
          ForEach(note.tags, (tag: string) => {
            Text(tag).fontSize(12).fontColor($r('app.color.body'))
              .padding({ left: 9, right: 9, top: 4, bottom: 4 })
              .margin({ right: 6, bottom: 6 })
              .backgroundColor($r('app.color.surface_card')).borderRadius(12)
          }, (tag: string) => tag)
        }.width('100%')
      }
    }
    .width('100%').padding({ top: 22, bottom: 22 })
    .alignItems(HorizontalAlign.Start)
    .backgroundColor(this.highlightedNoteId === note.id ? $r('app.color.primary_tint') : Color.Transparent)
    .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
  }

  @Builder
  private searchField() {
    SearchField({ value: this.query, placeholder: '搜索随记内容、来源或标签', placeholderFontSize: 13,
      focusKey: 'notes_search', focusRevision: this.searchRevision,
      onChange: (value: string) => { this.query = value; this.applyFilter(); },
      onSubmit: () => this.applyFilter() })
  }

  private async exportNotes(): Promise<void> {
    await this.data.exportNotes((data, current) => saveExport(
      this.getUIContext().getHostContext() as common.UIAbilityContext, 'study-notes-export.zip', data, current));
  }

  private beginExtraction(): void {
    if (this.noteEditor.editing || this.extracting) return;
    this.extractRevision++;
    this.extracting = true;
    this.onEditorBusyChange(true);
  }

  private closeExtraction(saved: boolean = false, createNew: boolean = false): void {
    this.extracting = false;
    this.onEditorBusyChange(false);
    if (createNew) this.startNew();
    else if (saved) this.load();
  }

  @Builder
  private desktopHeader() {
    Row({ space: 8 }) {
      ModulePageTitle({ title: '随记' }).layoutWeight(1)
      Row() { this.searchField() }.width(Math.max(220, Math.min(360, this.headerWidth - 440)))
      ToolbarAction({ label: 'AI提取', icon: $r('app.media.sparkles'), showLabel: this.headerWidth >= 720,
        available: !this.noteEditor.editing, onAction: () => this.beginExtraction() })
      ToolbarAction({ label: '导出', icon: $r('app.media.download'), showLabel: this.headerWidth >= 720,
        busy: this.data.exporting, onAction: () => this.exportNotes() })
      ModuleLogButton({ onOpenLog: this.onOpenLog })
    }.id('desktop_page_notes').width('100%').height(64).padding({ left: MODULE_HEADER_LEFT_INSET, right: 16 })
      .border({ width: { bottom: 1 }, color: $r('app.color.hairline_soft') })
      .onAreaChange((_oldArea, area) => this.headerWidth = Number(area.width))
  }

  @Builder
  private topTools() {
    if (!this.isLargeWorkspace()) {
    Column() {
      Row({ space: 8 }) {
        SearchField({
          value: this.query,
          placeholder: '搜索随记内容、来源或标签',
          placeholderFontSize: 13,
          focusKey: 'notes_search',
          focusRevision: this.searchRevision,
          onChange: (value: string) => { this.query = value; this.applyFilter(); },
          onSubmit: () => this.applyFilter()
        }).layoutWeight(1)
        ToolbarAction({ label: 'AI 提取', tooltip: '从学习材料中提取随记候选',
          icon: $r('app.media.wand_sparkles'), showLabel: this.toolbarLabels,
          onAction: () => this.beginExtraction() }).accessibilityText('AI提取随记')
        ToolbarAction({
          label: '新建随记', symbol: $r('sys.symbol.plus'), useSymbol: true, showLabel: this.toolbarLabels,
          onAction: () => this.startNew()
        }).id('note_create')
      }
      .width('100%').padding({ left: 16, right: 16, top: 8, bottom: 12 })
      .onAreaChange((_oldArea, area) => {
        const required = 32 + 280 + 8 + toolbarActionsWidth(['AI 提取', '新建随记']);
        this.toolbarLabels = this.workspaceBreakpoint !== WorkspaceBreakpoint.COMPACT &&
          Number(area.width) >= required + (this.toolbarLabels ? 0 : 12);
      })
    }
    .width('100%')
    .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
    .onAreaChange((_oldValue, newValue) => {
      this.topToolsHeight = Number(newValue.height);
      this.onScrollStateChange(this.scrollOffset >= this.topToolsHeight - 0.5);
    })
    }
  }

  @Builder
  private draftRow(draft: EditorDraft) {
    Row() {
      Row({ space: 10 }) {
        SymbolGlyph($r('sys.symbol.doc_text')).fontSize(17).fontColor([$r('app.color.muted')])
        Text(draft.label).fontSize(15).fontColor($r('app.color.ink')).layoutWeight(1)
          .maxLines(1).textOverflow({ overflow: TextOverflow.Ellipsis })
        Text('草稿').fontSize(12).fontColor($r('app.color.muted'))
        SymbolGlyph($r('sys.symbol.chevron_forward')).fontSize(13).fontColor([$r('app.color.muted')])
      }.width('100%').constraintSize({ minHeight: 44 })
        .padding({ left: 12, right: 12 }).borderRadius(8)
        .backgroundColor($r('app.color.surface_card'))
        .border({ width: 1, color: $r('app.color.hairline') })
        .accessibilityGroup(true).accessibilityText(draft.label + '，草稿')
        .onClick(() => this.restoreSavedNote(draft))
    }.width('100%').constraintSize({ maxWidth: READING_MAX_WIDTH })
      .padding({ left: this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 24,
        right: this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 24, top: 8 })
  }

  @Builder
  private list() {
    List({ scroller: this.noteScroller }) {
      ListItem() {
        Column() {
          this.topTools()
          InlineStatus({ text: this.data.loadFailed && this.visibleNotes.length === 0 && !this.data.loading ? '' : this.data.errorMessage, error: true,
            retry: this.data.loadFailed && !this.data.loading && this.visibleNotes.length > 0,
            onRetry: () => this.load() })
        }.onAreaChange((_oldArea, area) => this.listHeaderHeight = Number(area.height))
      }
      ForEach(this.newNoteDrafts, (draft: EditorDraft) => {
        ListItem() {
          Row() { this.draftRow(draft) }.width('100%').justifyContent(FlexAlign.Center)
        }
      }, (draft: EditorDraft) => draft.target)
      if (this.visibleNotes.length === 0 && this.newNoteDrafts.length === 0) {
        ListItem() {
          Column() {
            if (this.data.loading && this.data.notes.length === 0) {
              ContentLoadingState({ text: '正在加载随记…' }).layoutWeight(1)
            } else if (this.data.loadFailed) {
              LoadFailure({ title: '随记读取失败', message: this.data.errorMessage, onRetry: () => this.load() })
            } else {
              EmptyState({ symbol: $r('sys.symbol.lightbulb'),
                title: this.query || this.navigationYear !== 'all' || this.navigationTag !== 'all' ? '没有匹配的随记' : '暂无随记',
                description: this.query || this.navigationYear !== 'all' || this.navigationTag !== 'all' ?
                  '试试其他关键词，或调整年份和标签。' : '点击“新建随记”，单独记下值得回看的想法。例如：读完一节后先合上书，试着用自己的话解释。' })
            }
          }.width('100%').height(Math.max(0, this.noteViewportHeight - this.listHeaderHeight))
        }
      } else {
          ForEach(this.visibleNotes, (note: StudyNote) => {
            ListItem() {
              Row() {
                Column() { this.noteItem(note) }
                  .width('100%').constraintSize({ maxWidth: READING_MAX_WIDTH })
                  .padding({ left: this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 24,
                    right: this.workspaceBreakpoint === WorkspaceBreakpoint.COMPACT ? 16 : 24 })
              }.width('100%').justifyContent(FlexAlign.Center)
            }
              .onAreaChange((_oldValue, newValue) => {
                this.noteHeights.set(note.id, Number(newValue.height));
                this.updateNoteScrollProgress();
              })
          }, (note: StudyNote) => `${note.id}:${note.version}`)
      }
    }
    .width('100%').height('100%').backgroundColor($r('app.color.canvas'))
    .scrollBar(BarState.Off).edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
    .onAreaChange((_oldValue, newValue) => {
      this.noteViewportHeight = Number(newValue.height);
      this.updateNoteScrollProgress();
    })
    .onScroll(() => this.updateNoteScrollProgress())
  }

  @Builder
  private pageBody() {
    Row() {
        Stack({ alignContent: Alignment.BottomEnd }) {
          Stack() {
            ContentRefresh({ refreshSupported: !this.isLargeWorkspace(), refreshEnabled: !this.noteEditor.editing && !this.extracting,
              refreshId: 'notes_content_refresh', onRefresh: () => this.load(), content: () => { this.list() } })
              .width('100%').height('100%')
            ResultSurfaceCover({ controller: this.resultSurface })
          }.width('100%').height('100%').id('notes_result_surface')
          BackToTopControl({
            visible: this.scrollOffset > 8 && !this.extracting,
            progress: this.scrollProgress,
            scrollOffset: this.scrollOffset,
            onBackToTop: () => this.scrollToTop()
          })
            .margin({ right: this.isLargeWorkspace() ? 24 : 14, bottom: this.isLargeWorkspace() ? 24 : 14 })
            .zIndex(1)
        }
        .width('100%').height('100%')
    }
    .width('100%')
    .height('100%')
    .backgroundColor($r('app.color.canvas'))
  }

  @Builder
  private secondaryPage() {
    AppModalFrame({ content: (): void => this.secondaryPageContent() })
  }

  @Builder
  private secondaryPageContent() {
        Row() {
          Column() {
            if (this.noteEditor.editing) this.editor()
            else NoteCandidateExtractor({ tagOptions: this.data.availableTags, importRevision: this.extractRevision,
              onOpenAiSettings: this.onOpenAiSettings,
              newRevision: this.navigationNewRevision, onRegisterBack: (back: () => void) => this.extractorBack = back,
              onNew: () => this.closeExtraction(false, true),
              onBusyChange: (busy: boolean) => this.onEditorBusyChange(busy || this.extracting),
              onClose: () => this.closeExtraction(),
              onSaved: () => this.closeExtraction(true) })
          }
            .width('100%').constraintSize({ maxWidth: READING_MAX_WIDTH }).height('100%')
        }.width('100%').height('100%').justifyContent(FlexAlign.Center)
          .backgroundColor($r('app.color.canvas'))
  }

  build() {
    Column() {
      if (this.isLargeWorkspace()) {
        this.desktopHeader()
      }
      Stack() {
        Column() { this.pageBody() }.width('100%').height('100%')
        Row() {
          if (this.data.loading && this.data.notes.length > 0 && !this.noteEditor.editing && !this.extracting) {
            LoadingHintAnchor({ loading: true, onChange: this.onLoadingHintChange })
          }
        }.width('100%').height('100%').justifyContent(FlexAlign.Center).hitTestBehavior(HitTestMode.None)
      if (this.isLargeWorkspace() && (this.noteEditor.editing || this.extracting)) {
        this.secondaryPageContent()
      }
      if (!this.isLargeWorkspace()) {
        Column().width(0).height(0)
          .bindContentCover(this.noteEditor.editing || this.extracting, this.secondaryPage(), {
            transition: floatingSurfaceTransition(), backgroundColor: Color.Transparent, enableSafeArea: true,
            onWillDismiss: () => this.requestSecondaryBack()
          })
      }
      }.width('100%').layoutWeight(1)
    }.width('100%').height('100%')
  }
}
