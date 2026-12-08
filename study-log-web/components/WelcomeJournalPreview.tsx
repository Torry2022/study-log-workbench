"use client";

import { CalendarDays, FileText } from "lucide-react";
import { MarkdownPreview } from "./MarkdownPreview";

export function WelcomeJournalPreview() {
  return <div className="welcome-journal-preview" aria-label="学习日志示例">
    <div className="welcome-journal-toolbar"><span><FileText size={15} />学习日志</span><span><CalendarDays size={14} />今天</span></div>
    <MarkdownPreview active={false} content={"### 为学过的内容留下线索\n\n记下一个新概念，也记下理解它的过程。把阅读笔记和实践中的发现放在一起，让之后的自己能接着往下想。\n\n- 用自己的话解释一次\n- 留下尝试过的方法和结果\n- 写下接下来想弄明白的问题"} />
  </div>;
}
