"use client";

import { useEffect, useRef, useState } from "react";
import { FileText, Link2 } from "lucide-react";
import { Dialog, type DialogHandle } from "@study-log/ui";
import { internalLinkHeadings } from "@/lib/internal-links";
import { buildMarkdownOutline } from "@/lib/markdown-outline";
import { toEditableDayBody } from "@/lib/day-content";
import type { DayEntry } from "@/lib/types";

interface Target {
  title: string;
  index?: number;
  id?: string;
}
interface Choice {
  date: string;
  sections: { id: string; text: string; excerpt: string; number: number }[];
}

export function useReferenceTarget(active: boolean, revision: number,
  confirm: (options: { title: string; message: string; confirmLabel: string }) => Promise<boolean>) {
  const dialog = useRef<DialogHandle>(null);
  const [choice, setChoice] = useState<Choice>();
  const pending = useRef<((id: string | null) => void) | null>(null);
  function finish(id: string | null) {
    pending.current?.(id);
    pending.current = null;
    setChoice(undefined);
  }
  useEffect(() => {
    setChoice(undefined);
    return () => { pending.current?.(null); pending.current = null; };
  }, [active, revision]);

  async function resolve(day: DayEntry, target: Target, draft?: string, reviewed = false) {
    if (!target.title && !target.id) return "";
    const body = draft ?? toEditableDayBody(day.date, day.content);
    const headings = buildMarkdownOutline(body).filter(heading => heading.level === 3);
    const known = target.index !== undefined ? headings[target.index] : headings.find(item => item.id === target.id);
    if (known && known.text === target.title) return known.id;
    const matches = internalLinkHeadings(headings, target.title);
    if (matches.length === 1) return matches[0].id;
    if (!matches.length && reviewed) return "";
    if (!matches.length) {
      const accepted = await confirm({ title: "未找到目标小节", message: `${day.date} 的日志中找不到“${target.title}”。标题可能已更改，仍可查看当天的日志。`, confirmLabel: "查看当天" });
      return accepted ? "" : null;
    }
    const lines = body.split("\n");
    const sections = matches.map(item => {
      const index = headings.indexOf(item);
      const next = headings[index + 1];
      const excerpt = lines.slice(item.line, next ? next.line - 1 : undefined).join(" ").trim().slice(0, 160);
      return { id: item.id, text: item.text, excerpt, number: index + 1 };
    });
    return new Promise<string | null>(done => {
      pending.current?.(null);
      pending.current = done;
      setChoice({ date: day.date, sections });
    });
  }

  const picker = choice && <Dialog ref={dialog} title="选择同名小节" icon={Link2} subtitle={`${choice.date} 的日志`}
    kind="detail" closeLabel="取消选择" onClose={() => finish(null)}>
    <div className="internal-link-results">
      {choice.sections.map(section => <button className="internal-link-choice" type="button" key={section.id}
        onClick={() => dialog.current?.exit(() => finish(section.id))}>
        <span className="internal-link-result-icon" aria-hidden="true"><FileText size={17} /></span>
        <span className="internal-link-result-copy"><strong>{section.text}</strong><small>第 {section.number} 节</small>
          {section.excerpt && <span>{section.excerpt}</span>}</span>
        <span className="internal-link-result-action">查看</span>
      </button>)}
    </div>
  </Dialog>;
  return { resolve, picker };
}
