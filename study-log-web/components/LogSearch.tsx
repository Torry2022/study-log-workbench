"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import type { ReaderVisit, SearchListVisit } from "@/lib/reading-visit";
import { trackSearchHit, useResultBatch } from "@study-log/ui";
import { locateSearchHits, type ReadingHit, type SearchPreview, type SearchSelection } from "@/lib/search-reading";
import "@/app/log-search.css";

function highlight(text: string, query: string, ignoreCase: boolean) {
  const start = ignoreCase ? text.toLowerCase().indexOf(query.toLowerCase()) : text.indexOf(query);
  if (start < 0 || !query) return text;
  const end = start + query.length;
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export function LogSearchOptions({ options, activeIndex, query, ignoreCase, disabled, onSelect, batch, resume }: {
  batch: { current: SearchListVisit["batch"] };
  resume?: SearchListVisit["batch"];
  options: readonly SearchPreview[];
  activeIndex: number;
  query: string;
  ignoreCase: boolean;
  disabled: boolean;
  onSelect: (index: number) => void;
}) {
  const { start, limit, moreButton } = useResultBatch(options.length, query, activeIndex, resume);
  batch.current = { start, limit };
  return <>
    {start > 0 && moreButton}
    {options.slice(start, start + limit).map(({ date, matches, heading, sourceOnly }, offset) => {
      const index = start + offset;
      const first = !offset || options[index - 1].date !== date;
      const detail = matches[0] || "";
      return <button key={index} id={`search-candidate-${index}`} type="button" role="option"
        className={`result-item log-search-option${index === activeIndex ? " keyboard-active" : ""}`}
        aria-label={[date, heading, sourceOnly && "仅源码", detail].filter(Boolean).join("，")}
        aria-selected={index === activeIndex} aria-posinset={index + 1} aria-setsize={options.length}
        data-search-candidate-index={index} disabled={disabled} onClick={() => onSelect(index)}>
        {first && <time dateTime={date}>{date}</time>}
        {heading && <strong>{highlight(heading, query, ignoreCase)}</strong>}
        <span>{sourceOnly && <b>仅源码</b>}{highlight(detail, query, ignoreCase)}</span>
      </button>;
    })}
    {start === 0 && moreButton}
  </>;
}

function SourceLine({ hit, search }: { hit: ReadingHit; search: SearchSelection }) {
  const code = useRef<HTMLElement>(null);
  useEffect(() => {
    const mark = code.current?.querySelector("mark");
    if (mark && code.current) code.current.scrollTop = mark.offsetTop;
  }, [hit]);
  return <code ref={code} className="log-hit-source" tabIndex={0}>{highlight(hit.raw, search.query, search.ignoreCase)}</code>;
}

interface ReadingSearchProps {
  restored?: ReaderVisit;
  search: SearchSelection | null;
  saved: string;
  body: string;
  preview: { readonly current: HTMLElement | null };
  position: (element: HTMLElement) => void;
  located: (found: boolean) => void;
  clear: () => void;
}

export function useReadingSearch({ restored, search, saved, body, preview, position, located, clear }: ReadingSearchProps) {
  const result = useMemo(() => search && locateSearchHits(saved, body, search), [search, saved, body]);
  const [cursor, setCursor] = useState<{ result: typeof result; index: number }>();
  const [source, setSource] = useState<ReadingHit>();
  const resume = restored?.search === search ? restored.hit : undefined;
  const restoredIndex = useMemo(() => {
    if (!result || !resume) return result?.initial ?? 0;
    const matches = result.hits.filter(candidate => candidate.raw === resume.raw && candidate.heading === resume.heading);
    const exact = matches.length === 1 ? matches[0] : matches.find(candidate => candidate.line === resume.line);
    return exact ? result.hits.indexOf(exact) : -1;
  }, [result, resume]);
  const index = cursor && cursor.result === result ? cursor.index : restoredIndex;
  const hit = result?.hits[index];
  const count = result?.hits.length ?? 0;
  const firstJump = !cursor || cursor.result !== result;
  const isDate = Boolean(search && hit && hit.line <= 0 && search.date.includes(search.query));
  const actions = useRef({ position, located, clear });
  useEffect(() => { actions.current = { position, located, clear }; });

  useEffect(() => {
    if (!search) {
      setCursor(undefined);
      setSource(undefined);
      return;
    }
    if (!hit) {
      actions.current.located(false);
      actions.current.clear();
      return;
    }
    // Recreate highlights and the source preview without moving the reading position.
    if (firstJump && resume) {
      setSource(restored?.source ? hit : undefined);
      return;
    }
    if (isDate) {
      if (preview.current) actions.current.position(preview.current);
      if (firstJump) actions.current.located(true);
      if (count > 1) return;
      const timer = window.setTimeout(() => actions.current.clear(), 5000);
      return () => window.clearTimeout(timer);
    }
    let visible = false;
    return trackSearchHit(preview, element => actions.current.position(element), found => {
      visible = found;
      // A Markdown destination or delimiter can match the raw line but have
      // no visible text. Show exactly that line without entering edit mode.
      setSource(found ? undefined : hit);
      if (firstJump) actions.current.located(true);
    }, () => {
      if (visible && count === 1) actions.current.clear();
    });
  }, [preview, search, hit, count, isDate, firstJump, resume, restored?.source]);

  const textHighlight = useMemo(() => search && hit && !isDate ? {
    scope: search.scope, query: search.query, ignoreCase: search.ignoreCase, line: hit.line
  } : undefined, [search, hit, isDate]);
  const move = (delta: number) => setCursor({ result, index: (index + delta + count) % count });
  const controls = search && hit && (count > 1 || source === hit) ? <div className="log-hit-controls">
    <div className="log-hit-nav" role="group" aria-label="当日搜索结果">
      <span title={hit.heading}>{hit.heading || search.date}</span>
      {source === hit && <b>仅源码</b>}
      {count > 1 && <>
        <button type="button" title="上一处" aria-label="上一处" onClick={() => move(-1)}><ChevronUp size={17} /></button>
        <output aria-label="当前匹配">{index + 1} / {count}</output>
        <button type="button" title="下一处" aria-label="下一处" onClick={() => move(1)}><ChevronDown size={17} /></button>
      </>}
      <button type="button" title="关闭搜索定位" aria-label="关闭搜索定位" onClick={clear}><X size={16} /></button>
    </div>
    {source === hit && <SourceLine hit={hit} search={search} />}
  </div> : null;
  const date = isDate && search ? highlight(search.date, search.query, search.ignoreCase) : undefined;
  return { controls, textHighlight, date, hit, source: Boolean(hit && source === hit) };
}
