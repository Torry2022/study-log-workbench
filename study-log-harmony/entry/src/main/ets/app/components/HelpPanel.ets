import { AppModalScrim } from '../../common/ui/AppModalScrim';
import { WorkspaceBreakpoint } from '../../common/AppConfig';
import { workspaceCodeFamily, workspaceSerifFamily } from '../../common/ui/Typography';
import { iconTint } from '../../common/ui/IconTint';
import { FrameAction } from '../../common/ui/FrameAction';
import { expandSection } from '../../common/ui/WorkspaceMotion';
import { WORKSPACE_TIPS } from '../../common/ui/WorkspaceTips';

@Component
export struct HelpPanel {
  @Consume('workspaceBreakpoint') private workspaceBreakpoint: WorkspaceBreakpoint;
  @State private shortcutsOpen: boolean = false;
  private helpScroller: Scroller = new Scroller();
  private shortcutsTop: number = 0;
  onClose: () => void = () => {};

  private isLargeWorkspace(): boolean {
    return this.workspaceBreakpoint === WorkspaceBreakpoint.LARGE ||
      this.workspaceBreakpoint === WorkspaceBreakpoint.EXTRA_LARGE;
  }

  @Builder
  private helpAction(title: string, description: string) {
    Column({ space: 4 }) {
      Text(title).width('100%').fontSize(13).fontWeight(FontWeight.Medium)
        .fontColor($r('app.color.body_strong'))
      Text(description).width('100%').fontSize(12).lineHeight(19).fontColor($r('app.color.muted'))
    }
    .width('49%').constraintSize({ minHeight: 82 }).padding({ left: 12, right: 12, top: 10, bottom: 10 })
    .margin({ bottom: 8 })
    .alignItems(HorizontalAlign.Start).backgroundColor($r('app.color.surface_soft'))
    .border({ width: 1, color: $r('app.color.hairline_soft') }).borderRadius(8)
  }

  @Builder
  private helpLinkExample(code: string, description: string) {
    Row({ space: 10 }) {
      Text(code).layoutWeight(1).padding({ left: 7, right: 7, top: 5, bottom: 5 })
        .fontFamily(workspaceCodeFamily(this.workspaceBreakpoint)).fontSize(11).fontColor($r('app.color.body_strong'))
        .backgroundColor($r('app.color.canvas')).borderRadius(4).maxLines(1)
        .textOverflow({ overflow: TextOverflow.Ellipsis })
      Text(description).fontSize(11).fontColor($r('app.color.muted')).maxLines(1)
    }.width('100%')
  }

  @Builder
  private helpShortcut(keys: string, action: string, note: string = '') {
    Row({ space: 10 }) {
      Text(keys).width(150).constraintSize({ minHeight: 24 }).padding({ left: 7, right: 7, top: 4, bottom: 4 })
        .fontFamily(workspaceCodeFamily(this.workspaceBreakpoint)).fontSize(10).fontColor($r('app.color.body_strong'))
        .backgroundColor($r('app.color.surface_soft'))
        .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(4)
      Column({ space: 1 }) {
        Text(action).width('100%').fontSize(11).fontColor($r('app.color.body'))
        if (note) Text(note).width('100%').fontSize(10).fontColor($r('app.color.muted_soft'))
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
    }
    .width('100%').constraintSize({ minHeight: 34 }).padding({ top: 4, bottom: 4 })
    .border({ width: { bottom: 1 }, color: $r('app.color.hairline_soft') })
  }

  @Builder
  private globalHelpShortcuts() {
    Column() {
      Text('全局').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('Ctrl + Shift + F', '聚焦顶部搜索')
      this.helpShortcut('Ctrl + G', '跳转日志日期', '编辑器内用于下一个匹配项')
      this.helpShortcut('Ctrl + Alt + N', '选择新建日期')
      this.helpShortcut('Ctrl + Alt + Q', '新建知识问答')
      this.helpShortcut('F1', '打开使用帮助')
      this.helpShortcut('F6 / Shift + F6', '切换工作区焦点')
      this.helpShortcut('Alt / F10', '聚焦 PC 菜单栏', '方向键选择，Enter 执行')
      this.helpShortcut('Esc', '关闭最上层浮层', '没有浮层时退出阅读模式')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private readingHelpShortcuts() {
    Column() {
      Text('搜索与阅读').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('↑ / ↓', '选择搜索结果')
      this.helpShortcut('Enter', '打开选中的搜索结果')
      this.helpShortcut('Alt + ← / →', '上一篇 / 下一篇日志', '浏览模式，输入框外')
      this.helpShortcut('Alt + ↑', '返回当前阅读区顶部', '输入框外')
      this.helpShortcut('Ctrl + S', '保存当前日志或随记')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private editorCommonHelpShortcuts() {
    Column() {
      Text('源码常用编辑').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('Ctrl + Z', '撤销')
      this.helpShortcut('Ctrl + Y / Ctrl + Shift + Z', '重做')
      this.helpShortcut('Alt + ↑ / ↓', '上移或下移当前行、选中行')
      this.helpShortcut('Alt + Shift + ↑ / ↓', '向上或向下复制当前行、选中行')
      this.helpShortcut('Tab / Shift + Tab', '增加或减少行缩进')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private editorSearchHelpShortcuts() {
    Column() {
      Text('源码查找与选中').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('Ctrl + F', '打开查找与替换', '源码或分屏模式')
      this.helpShortcut('F3 / Shift + F3', '下一个 / 上一个匹配项')
      this.helpShortcut('Ctrl + G / Ctrl + Shift + G', '下一个 / 上一个匹配项', '编辑器或查找面板内')
      this.helpShortcut('Ctrl + Alt + G', '跳转行号')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private markdownHelpShortcuts() {
    Column() {
      Text('Markdown 排版').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('Ctrl + B / I / `', '加粗 / 斜体 / 行内代码', '日志编辑器内')
      this.helpShortcut('Ctrl + K / Ctrl + Shift + K', '插入链接 / 内部链接', '日志编辑器内')
      this.helpShortcut('Ctrl + Alt + 3 / 4 / 5 / 6', '切换三级至六级标题', '日志编辑器内')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private qaHelpShortcuts() {
    Column() {
      Text('知识问答').width('100%').fontSize(12).fontWeight(FontWeight.Bold).fontColor($r('app.color.muted'))
        .margin({ bottom: 4 })
      this.helpShortcut('Enter', '发送问题')
      this.helpShortcut('Shift + Enter', '输入换行', '中文输入法确认候选时不发送')
    }.width('100%').alignItems(HorizontalAlign.Start)
  }

  @Builder
  private helpDialogHeader() {
    Row({ space: 12 }) {
      Row() {
        Image($r('app.media.circle_help')).width(20).height(20).colorFilter(iconTint($r('app.color.primary')))
      }.width(38).height(38).justifyContent(FlexAlign.Center)
        .backgroundColor($r('app.color.surface_soft'))
        .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(8)
      Column({ space: 2 }) {
        Text('使用帮助').fontFamily(workspaceSerifFamily(this.workspaceBreakpoint)).fontSize(28).fontColor($r('app.color.ink'))
        Text('常用操作与快捷键').fontSize(11).fontColor($r('app.color.muted'))
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
      Button({ type: ButtonType.Normal }) {
        SymbolGlyph($r('sys.symbol.xmark')).fontSize(17).fontColor([$r('app.color.ink')])
      }.width(36).height(36).padding(0)
        .backgroundColor($r('app.color.surface_soft'))
        .border({ width: 1, color: $r('app.color.hairline') })
        .borderRadius(8).clip(true)
        .key('help_close_button').id('workspace_help_close').accessibilityText('关闭帮助').bindTips('关闭帮助', WORKSPACE_TIPS).onClick(() => this.onClose())
    }
    .width('100%').height(68).padding({ left: 20, right: 20 })
    .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
  }

  @Builder
  private desktopHelpDialog() {
    Column() {
      this.helpDialogHeader()
      Scroll() {
        Column({ space: 18 }) {
          Column({ space: 9 }) {
            Text('常用操作').width('100%').fontSize(14).fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.ink'))
            Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.SpaceBetween }) {
              this.helpAction('日志与源文件', '左侧按日志操作，保存时只写回该日志，月度或年度 Markdown 源文件仍保持完整。')
              this.helpAction('阅读与编辑', '浏览、源码、分栏会延续当前内容；离开未保存的日志前会先请求确认。')
              this.helpAction('搜索与定位', '顶部搜索用于全文检索；左栏标题搜索只在当前月份内定位日志；日期按钮可直接跳转。')
              this.helpAction('收藏与问答', '收藏日志小节后可分组管理；知识问答的来源条目可回到对应日志。')
              this.helpAction('备份恢复', '备份入口只恢复当前日志的历史内容，恢复前会保留当前版本，不会覆盖整份源文件。')
            }.width('100%')
          }.width('100%').alignItems(HorizontalAlign.Start)

          Row({ space: 18 }) {
            Row({ space: 10 }) {
              SymbolGlyph($r('sys.symbol.link')).fontSize(18).fontColor([$r('app.color.primary')])
              Column({ space: 3 }) {
                Text('内部链接').fontSize(14).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
                Text('在源码区按以下格式填写，可跳转到指定日志或小节。')
                  .fontSize(11).lineHeight(18).fontColor($r('app.color.muted'))
              }.layoutWeight(1).alignItems(HorizontalAlign.Start)
            }.layoutWeight(1).alignItems(VerticalAlign.Top)
            Column({ space: 6 }) {
              this.helpLinkExample('[[2026-06-01]]', '跳转到指定日志')
              this.helpLinkExample('[[2026-06-01#Coding Agent]]', '跳转到指定小节')
              this.helpLinkExample('[[2026-06-01#Coding Agent|阅读笔记]]', '自定义显示文字')
            }.layoutWeight(1)
          }
          .width('100%').padding(14).alignItems(VerticalAlign.Top)
          .backgroundColor($r('app.color.primary_tint'))
          .border({ width: 1, color: $r('app.color.wiki_selected_border') }).borderRadius(8)

          Column({ space: 9 }) {
            Text('快捷键').width('100%').fontSize(14).fontWeight(FontWeight.Medium)
              .fontColor($r('app.color.ink'))
            Text('以下为 PC 与外接键盘的常用操作。源码快捷键仅在编辑器聚焦时生效；同一键位在搜索框、问答输入框等区域按当前控件处理。')
              .width('100%').fontSize(11).lineHeight(18).fontColor($r('app.color.muted'))
            Row({ space: 18 }) {
              Column({ space: 16 }) {
                this.globalHelpShortcuts()
              }.layoutWeight(1)
              Column({ space: 16 }) {
                this.readingHelpShortcuts()
              }.layoutWeight(1)
            }.width('100%').alignItems(VerticalAlign.Top)
            Row({ space: 18 }) {
              Column({ space: 16 }) {
                this.editorCommonHelpShortcuts()
              }.layoutWeight(1)
              Column({ space: 16 }) {
                this.editorSearchHelpShortcuts()
              }.layoutWeight(1)
            }.width('100%').alignItems(VerticalAlign.Top)
            Row({ space: 18 }) {
              Column({ space: 16 }) {
                this.markdownHelpShortcuts()
              }.layoutWeight(1)
              Column({ space: 16 }) {
                this.qaHelpShortcuts()
              }.layoutWeight(1)
            }.width('100%').alignItems(VerticalAlign.Top)
          }.width('100%').alignItems(HorizontalAlign.Start)
        }.width('100%').padding(20).alignItems(HorizontalAlign.Start)
      }.layoutWeight(1).width('100%').scrollBar(BarState.Auto).edgeEffect(EdgeEffect.Spring, { alwaysEnabled: true })
    }
    .width('76%').height('84%').constraintSize({ maxWidth: 760, maxHeight: 780 })
    .backgroundColor($r('app.color.canvas'))
    .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(12)
    .shadow({ radius: 22, color: $r('app.color.popover_shadow'), offsetY: 8 })
  }

  private toggleShortcuts(): void {
    expandSection(this.getUIContext(), () => this.shortcutsOpen = !this.shortcutsOpen);
    if (!this.shortcutsOpen) return;
    this.getUIContext().postFrameCallback(new FrameAction(() => {
      if (this.shortcutsOpen && !this.isLargeWorkspace()) {
        this.helpScroller.scrollTo({ xOffset: 0, yOffset: Math.max(0, this.shortcutsTop - 12),
          animation: { duration: 220, curve: Curve.EaseOut } });
      }
    }));
  }

  @Builder
  private touchTopic(icon: Resource, title: string, instruction: string) {
    Row({ space: 12 }) {
      Image(icon).width(18).height(18).colorFilter(iconTint($r('app.color.primary'))).margin({ top: 2 })
      Column({ space: 4 }) {
        Text(title).fontSize(14).lineHeight(21).fontWeight(FontWeight.Medium).fontColor($r('app.color.ink'))
        Text(instruction).fontSize(13).lineHeight(21).fontColor($r('app.color.muted'))
      }.layoutWeight(1).alignItems(HorizontalAlign.Start)
    }.width('100%').alignItems(VerticalAlign.Top)
  }

  @Builder
  private noteHelp() {
    this.touchTopic($r('app.media.wand_sparkles'), '从文档提取随记',
      '在随记页点魔棒图标，选择文档。提取后逐条查看，勾选要保存的随记。')
  }

  @Builder
  private compactHelpDialog() {
    Flex({ direction: FlexDirection.Column, alignItems: ItemAlign.Center }) {
      Row() {
        Text('使用帮助').fontFamily(workspaceSerifFamily(this.workspaceBreakpoint)).fontSize(24)
          .fontColor($r('app.color.ink')).layoutWeight(1)
        Button({ type: ButtonType.Normal }) {
          SymbolGlyph($r('sys.symbol.xmark')).fontSize(17).fontColor([$r('app.color.ink')])
        }.width(36).height(36).padding(0).borderRadius(8).clip(true)
          .backgroundColor($r('app.color.surface_soft')).key('help_close_button').id('workspace_help_close')
          .accessibilityText('关闭帮助').bindTips('关闭帮助', WORKSPACE_TIPS).onClick(() => this.onClose())
      }.width('100%').height(58).flexShrink(0).padding({ left: 18, right: 18 })
        .border({ width: { bottom: 1 }, color: $r('app.color.hairline') })
      Scroll(this.helpScroller) {
        Column({ space: 16 }) {
          this.touchTopic($r('app.media.calendar_days'), '按日期打开日志',
            '点左上角的菜单，或从屏幕左侧内缘向右滑。选月份和日期，也可以直接点「今天」。')
          this.touchTopic($r('app.media.edit_3'), '编辑与保存',
            '点日期旁的铅笔开始编辑，写完点保存。离开时如果还有未保存的修改，会先提示你确认。')
          this.touchTopic($r('app.media.search'), '查找日志内容',
            '点顶部的放大镜，输入关键词。点一条搜索结果可跳到对应的日志。')
          this.touchTopic($r('app.media.database_backup'), '查看历史版本',
            '点日期行最右侧的按钮，选择「历史版本」。选一份版本与当前内容对比，确认后才会恢复。')
          this.noteHelp()
          Button({ type: ButtonType.Normal }) {
            Row({ space: 8 }) {
              Text('外接键盘快捷键').fontSize(14).fontWeight(FontWeight.Medium)
                .fontColor($r('app.color.ink')).layoutWeight(1).textAlign(TextAlign.Start)
              SymbolGlyph($r('sys.symbol.chevron_down')).fontSize(14)
                .fontColor([$r('app.color.muted')]).rotate({ angle: this.shortcutsOpen ? 180 : 0 })
            }.width('100%')
          }.width('100%').height(46).padding({ left: 12, right: 12 }).borderRadius(8)
            .backgroundColor($r('app.color.surface_soft')).id('help_keyboard_toggle')
            .accessibilityText(this.shortcutsOpen ? '收起外接键盘快捷键' : '展开外接键盘快捷键')
            .onAreaChange((_old, area) => this.shortcutsTop = Number(area.position.y))
            .onClick(() => this.toggleShortcuts())
          if (this.shortcutsOpen) {
            Text('源码快捷键仅在编辑器中生效。光标在输入框时，按键由输入框处理。')
              .width('100%').fontSize(12).lineHeight(19).fontColor($r('app.color.muted'))
            this.globalHelpShortcuts()
            this.readingHelpShortcuts()
            this.editorCommonHelpShortcuts()
            this.editorSearchHelpShortcuts()
            this.markdownHelpShortcuts()
            this.qaHelpShortcuts()
          }
        }.width('100%').padding({ left: 18, right: 18, top: 16, bottom: 16 }).alignItems(HorizontalAlign.Start)
      }.id('help_topics').width('100%').height(LayoutPolicy.wrapContent).flexShrink(1).constraintSize({ maxHeight: 580 })
        .align(Alignment.TopStart).scrollBar(BarState.Auto)
    }.width('94%').constraintSize({ maxWidth: 540, maxHeight: '90%' }).height(LayoutPolicy.wrapContent)
      .backgroundColor($r('app.color.canvas'))
      .border({ width: 1, color: $r('app.color.hairline') }).borderRadius(12).clip(true)
  }

  build() {
    Stack({ alignContent: Alignment.Center }) {
      AppModalScrim({ onDismiss: this.onClose })
      if (this.isLargeWorkspace()) this.desktopHelpDialog()
      else this.compactHelpDialog()
    }.width('100%').height('100%')
  }
}
