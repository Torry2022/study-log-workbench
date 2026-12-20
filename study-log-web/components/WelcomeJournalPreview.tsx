"use client";

import { CalendarDays, FileText } from "lucide-react";
import { MarkdownPreview } from "./MarkdownPreview";

export function WelcomeJournalPreview() {
  return <div className="welcome-journal-preview" aria-label="学习日志示例">
    <div className="welcome-journal-toolbar"><span><FileText size={15} />日志示例</span><span><CalendarDays size={14} />今天</span></div>
    <MarkdownPreview active={false} content={"### 1. 欢迎使用学习日志工作台\n\n这是一篇**使用示例**，带你认识工作台和 Markdown 的写法。可以修改它，也可以删除后开始自己的记录。"} />
  </div>;
}
