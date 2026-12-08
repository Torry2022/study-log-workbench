"use client";

import { CalendarDays, FileText } from "lucide-react";
import { MarkdownPreview } from "./MarkdownPreview";

export function WelcomeJournalPreview() {
  return <div className="welcome-journal-preview" aria-label="学习日志示例">
    <div className="welcome-journal-toolbar"><span><FileText size={15} />日志示例</span><span><CalendarDays size={14} />今天</span></div>
    <MarkdownPreview active={false} content={"### 排查搜索请求重复发送\n\n切换页面后，一次搜索会发送两次请求。检查代码发现，旧页面的事件监听器仍然生效。\n\n在页面卸载时移除监听器，再次切换页面，确认每次搜索只发送一次请求。"} />
  </div>;
}
