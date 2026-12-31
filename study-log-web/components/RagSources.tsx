"use client";

import { BookOpen, ChevronDown, FileText } from "lucide-react";
import { useState } from "react";
import { useRagDisclosure } from "@/hooks/use-rag-disclosure";
import type { RagCitation } from "@/lib/rag-types";

export interface RagSourceView { expanded: boolean; detail: string | null }

export function RagSources({ messageId, periodLabel, citations, initialView, onView, onOpen, onDisclosure }: {
  messageId: string; periodLabel?: string; citations: RagCitation[];
  initialView?: RagSourceView; onView: (view: RagSourceView) => void;
  onOpen: (messageId: string, source: RagCitation, target: HTMLButtonElement) => void;
  onDisclosure: (followAtBottom: boolean) => void;
}) {
  const [{ expanded, detail }, setView] = useState(initialView || { expanded: false, detail: null });
  const disclosure = useRagDisclosure<HTMLDivElement>(expanded);
  const change = (view: RagSourceView) => { setView(view); onView(view); };

  const period = periodLabel && <span className="rag-answer-period">{periodLabel}</span>;
  if (!citations.length) return period || null;
  const shown = expanded ? citations : citations.slice(0, 3);
  return <div className="rag-citations" aria-label="回答来源">
    <div className="rag-citations-title"><BookOpen size={14} />来源<span>{citations.length}</span>{period}</div>
    <div className="rag-citation-list" ref={disclosure.ref} id={`rag-sources-${messageId}`}>
      {shown.map(source => <div key={source.sourceId} data-rag-source={source.sourceId} id={`rag-source-${messageId}:${source.sourceId}`}
        className={`rag-citation-entry${detail === source.sourceId ? " expanded" : ""}`}>
        <button className="rag-citation" type="button" aria-expanded={detail === source.sourceId}
          onClick={() => { onDisclosure(false); change({ expanded, detail: detail === source.sourceId ? null : source.sourceId }); }}>
          <span>{source.sourceId}</span><strong>{source.date}</strong>
          <em>{source.heading || "日志原文"}</em><ChevronDown size={14} />
        </button>
        {detail === source.sourceId && <div className="rag-citation-detail"><p>{source.excerpt || "这条回答没有保存摘录，无法还原当时的依据。"}</p>
          <button type="button" onClick={event => onOpen(messageId, source, event.currentTarget)}><FileText size={14} />
            查看原日志</button></div>}
      </div>)}
    </div>
    {citations.length > 3 && <button className="rag-list-toggle" type="button" aria-expanded={expanded} aria-controls={`rag-sources-${messageId}`}
      onClick={() => { onDisclosure(true); disclosure.prepare(); change({ expanded: !expanded, detail }); }}>
      {expanded ? "收起来源" : `展开剩余 ${citations.length - 3} 条来源`}<ChevronDown size={14} aria-hidden="true" />
    </button>}
  </div>;
}
