"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronUp, FileText, Link2, Search, TextCursorInput, X } from "lucide-react";
import { Dialog, type DialogHandle } from "./Dialog";
import { WorkspaceState } from "./WorkspaceState";

export interface LinkTarget {
  kind: "day" | "heading";
  date: string;
  heading: string | null;
  preview: string;
  context?: string;
  ambiguous?: boolean;
  unsupported?: boolean;
  targetVersion?: string;
}

export interface LinkQuery {
  query: string;
  date: string;
  ignoreCase: boolean;
  headingsOnly: boolean;
  offset: number;
}

interface Props {
  initialAlias?: string;
  search: (options: LinkQuery, signal: AbortSignal) => Promise<{ results: LinkTarget[]; hasMore?: boolean }>;
  verify: (date: string, version: string, signal: AbortSignal) => Promise<boolean>;
  format: (target: LinkTarget, alias: string) => string;
  onClose: () => void;
  onInsert: (markdown: string) => void;
}

function excerpt(text: string, query: string, ignoreCase: boolean) {
  const needle = query.trim();
  if (!needle) return text;
  const at = ignoreCase ? text.toLowerCase().indexOf(needle.toLowerCase()) : text.indexOf(needle);
  if (at < 0) return text;
  const end = at + needle.length;
  return <>{text.slice(0, at)}<mark>{text.slice(at, end)}</mark>{text.slice(end)}</>;
}

export function LinkPicker({ initialAlias = "", search, verify, format, onClose, onInsert }: Props) {
  const [query, setQuery] = useState(initialAlias);
  const [date, setDate] = useState("");
  const [headingsOnly, setHeadingsOnly] = useState(false);
  const [ignoreCase, setIgnoreCase] = useState(true);
  const [searchRevision, setSearchRevision] = useState(0);
  const [resultsKey, setResultsKey] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const moreRequestRef = useRef<AbortController | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const immediateSearchRef = useRef(false);
  const searchKey = JSON.stringify([query, date, headingsOnly, ignoreCase]);
  const [customAlias, setCustomAlias] = useState("");
  const [results, setResults] = useState<LinkTarget[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState<number | null>(null);
  const [selectionError, setSelectionError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const verification = useRef<AbortController | null>(null);
  const canChoose = !loading && !error && !verifying && resultsKey === searchKey;
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [activeSource, setActiveSource] = useState<"keyboard" | "pointer" | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const requestSequenceRef = useRef(0);
  const dialog = useRef<DialogHandle>(null);

  // The editor can change during the request or the close animation.
  const insert = useRef(onInsert);
  insert.current = onInsert;

  function cancelVerification() {
    verification.current?.abort();
    verification.current = null;
  }

  async function chooseCandidate(candidate: LinkTarget) {
    if (!canChoose || verification.current || candidate.ambiguous || candidate.unsupported) return;
    if (!candidate.targetVersion) {
      setSelectionError("请先升级工作台服务，再插入内部链接。");
      return;
    }
    const controller = new AbortController();
    verification.current = controller;
    setSelectionError("");
    setVerifying(true);
    try {
      const markdown = format(candidate, initialAlias || customAlias);
      const valid = await verify(candidate.date, candidate.targetVersion, controller.signal);
      if (controller.signal.aborted) return;
      if (!valid) {
        setSelectionError("目标日志已更新或删除，请重新选择。");
        searchNow();
        return;
      }
      verification.current = null;
      dialog.current?.exit(() => insert.current(markdown));
    } catch (selectionError) {
      if (!controller.signal.aborted) setSelectionError(selectionError instanceof Error ? selectionError.message : "无法创建内部链接");
    } finally {
      if (verification.current === controller) {
        verification.current = null;
        setVerifying(false);
      }
    }
  }

  useEffect(() => {
    setSelectionError("");
    setVerifying(false);
    return cancelVerification;
  }, [searchKey, customAlias]);

  useEffect(() => {
    const frame = requestAnimationFrame(() => searchInputRef.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, []);

  function searchNow() {
    cancelVerification();
    setVerifying(false);
    immediateSearchRef.current = true;
    setSearchRevision(current => current + 1);
  }

  useEffect(() => {
    moreRequestRef.current?.abort();
    moreRequestRef.current = null;
    setLoadingMore(false);
    setMoreError("");
    const sequence = ++requestSequenceRef.current;
    const controller = new AbortController();
    const delay = immediateSearchRef.current ? 0 : 160;
    immediateSearchRef.current = false;
    setLoading(true);
    setError("");
    setExpanded(null);
    setActiveIndex(null);
    setActiveSource(null);
    const timer = window.setTimeout(async () => {
      try {
        const response = await search({ query, date, headingsOnly, ignoreCase, offset: 0 }, controller.signal);
        if (controller.signal.aborted || requestSequenceRef.current !== sequence) return;
        if (listRef.current) listRef.current.scrollTop = 0;
        setResults(response.results);
        setResultsKey(searchKey);
        setHasMore(response.hasMore === true);
      } catch (requestError) {
        if (controller.signal.aborted || requestSequenceRef.current !== sequence) return;
        setError(requestError instanceof Error ? requestError.message : "读取链接目标失败");
      } finally {
        if (!controller.signal.aborted && requestSequenceRef.current === sequence) setLoading(false);
      }
    }, delay);
    return () => { window.clearTimeout(timer); controller.abort(); moreRequestRef.current?.abort(); };
  }, [search, query, date, headingsOnly, ignoreCase, searchKey, searchRevision]);

  async function loadMore() {
    if (!canChoose || !hasMore || moreRequestRef.current) return;
    const controller = new AbortController();
    moreRequestRef.current = controller;
    const sequence = requestSequenceRef.current;
    setLoadingMore(true);
    setMoreError("");
    try {
      const response = await search({ query, date, headingsOnly, ignoreCase, offset: results.length }, controller.signal);
      if (controller.signal.aborted || requestSequenceRef.current !== sequence) return;
      setResults(current => [...current, ...response.results]);
      setHasMore(response.hasMore === true);
    } catch (requestError) {
      if (!controller.signal.aborted && requestSequenceRef.current === sequence) setMoreError(requestError instanceof Error ? requestError.message : "读取更多目标失败");
    } finally {
      if (moreRequestRef.current === controller) {
        moreRequestRef.current = null;
        setLoadingMore(false);
      }
    }
  }

  useEffect(() => {
    if (!canChoose || !hasMore || loadingMore || moreError || !sentinelRef.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) void loadMore();
    }, { root: listRef.current, rootMargin: "120px" });
    observer.observe(sentinelRef.current);
    return () => observer.disconnect();
  }, [canChoose, hasMore, loadingMore, moreError, results.length, searchKey]);

  useEffect(() => {
    if (activeSource === "keyboard" && activeIndex !== null) listRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, activeSource]);

  return <Dialog ref={dialog} title="插入内部链接" icon={Link2} subtitle="选择要链接的日志或小节"
    closeLabel="关闭内部链接选择器" onClose={onClose} kind="picker" beforeClose={() => { cancelVerification(); return true; }}
    backdropClass="internal-link-dialog-backdrop" className="internal-link-dialog">
      <div className="internal-link-dialog-controls">
        <div className="internal-link-search">
          <div className="internal-link-search-field">
            <Search size={16} aria-hidden="true" />
            <input ref={searchInputRef} value={query} aria-label="搜索链接目标" role="combobox" aria-autocomplete="list" aria-expanded="true"
              aria-controls="internal-link-results" aria-activedescendant={activeIndex !== null && results[activeIndex] ? `internal-link-result-${activeIndex}` : undefined}
              placeholder={headingsOnly ? "搜索小节标题" : date ? "标题或正文" : "搜索日期、标题或正文"} onChange={event => setQuery(event.target.value)}
              onFocus={() => { setActiveIndex(null); setActiveSource(null); }} onKeyDown={event => {
                if (event.nativeEvent.isComposing) return;
                if ((event.key === "ArrowDown" || event.key === "ArrowUp") && canChoose && results.length) {
                  event.preventDefault();
                  const current = activeSource === "keyboard" ? activeIndex : null;
                  setActiveIndex(event.key === "ArrowDown" ? Math.min((current ?? -1) + 1, results.length - 1) : Math.max((current ?? 0) - 1, 0));
                  setActiveSource("keyboard");
                } else if (event.altKey && (event.key === "ArrowRight" || event.key === "ArrowLeft") && activeIndex !== null && results[activeIndex]?.context) {
                  event.preventDefault();
                  setExpanded(event.key === "ArrowRight" ? activeIndex : null);
                } else if (event.key === "Enter" && !verifying) {
                  event.preventDefault();
                  if (!canChoose || activeIndex === null || !results[activeIndex]) searchNow();
                  else if (results[activeIndex].ambiguous || results[activeIndex].unsupported) {
                    listRef.current?.querySelectorAll<HTMLElement>(".internal-link-row")[activeIndex]?.querySelector<HTMLButtonElement>(".internal-link-whole-day")?.focus();
                  } else void chooseCandidate(results[activeIndex]);
                }
              }} />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="清空目标搜索"><X size={15} /></button>}
          </div>
          {date && <div className="internal-link-date-filter"><CalendarDays size={14} aria-hidden="true" /><span>{date}</span>
            <button type="button" onClick={() => { immediateSearchRef.current = true; setDate(""); }} aria-label="清除日期筛选"><X size={15} /></button></div>}
          <div className="internal-link-search-tools">
            <button type="button" aria-label="仅搜索小节标题" title="仅搜索小节标题" aria-pressed={headingsOnly}
              onClick={() => { immediateSearchRef.current = true; setHeadingsOnly(current => !current); }}>H3</button>
            <button type="button" aria-label="区分大小写" title="区分大小写" aria-pressed={!ignoreCase}
              onClick={() => { immediateSearchRef.current = true; setIgnoreCase(current => !current); }}>Aa</button>
            <label className={`internal-link-date-toggle${date ? " active" : ""}`} title="筛选日志日期"><CalendarDays size={16} aria-hidden="true" />
              <input type="date" aria-label="筛选日志日期" value={date} onChange={event => { immediateSearchRef.current = true; setDate(event.target.value); }} /></label>
            <button type="button" aria-label="查询链接目标" title="查询" onClick={searchNow}><Search size={16} /></button>
          </div>
        </div>
        {!initialAlias && <label className="internal-link-alias-row"><span className="internal-link-alias"><TextCursorInput size={16} aria-hidden="true" />
          <input value={customAlias} onChange={event => setCustomAlias(event.target.value)} placeholder="链接文字（留空用标题）" aria-label="自定义显示文字" />
          {customAlias && <button type="button" onClick={() => setCustomAlias("")} aria-label="清空显示文字"><X size={15} /></button>}
        </span></label>}
      </div>
      <div ref={listRef} id="internal-link-results" className="internal-link-results" role="listbox" aria-label="内部链接目标" aria-busy={loading || verifying}
        onMouseLeave={() => { if (activeSource === "pointer") { setActiveIndex(null); setActiveSource(null); } }}>
        {loading && results.length === 0 ? <WorkspaceState kind="loading" title="正在读取目标" className="internal-link-state" />
          : error && results.length === 0 ? <WorkspaceState kind="error" title={error} className="internal-link-state" actions={<button type="button" className="button secondary" onClick={searchNow}>重试</button>} />
            : results.length === 0 ? <WorkspaceState kind="empty" title={selectionError || "没有匹配的日志或小节"} className="internal-link-state" />
              : results.map((candidate, index) => {
                const wholeDayOnly = candidate.ambiguous || candidate.unsupported;
                const showContext = expanded === index;
                const preview = showContext ? candidate.context : candidate.preview;
                const id = `internal-link-result-${index}`;
                const toggle = showContext ? "收起上下文" : "展开上下文";
                return <div key={id} className={`internal-link-row${activeIndex === index ? " active" : ""}`}
                  onMouseMove={() => { setActiveIndex(index); setActiveSource("pointer"); }}>
                  <button id={id} type="button" className="internal-link-choice" role="option" aria-selected={index === activeIndex}
                    disabled={!canChoose || wholeDayOnly} onClick={() => void chooseCandidate(candidate)}>
                    <span className="internal-link-result-icon" aria-hidden="true">{candidate.kind === "day" ? <CalendarDays size={17} /> : <FileText size={17} />}</span>
                    <span className="internal-link-result-copy">
                      <strong>{candidate.kind === "day" ? `${candidate.date} 的日志` : candidate.heading}</strong>
                      {candidate.kind === "heading" && <small>{candidate.date}</small>}
                      {preview && <span>{excerpt(preview, query, ignoreCase)}</span>}
                      {wholeDayOnly && <span className="internal-link-reason">{candidate.ambiguous
                        ? "同一天有多个同名小节，请改为链接整篇日志。"
                        : "小节标题包含不支持的字符，请改为链接整篇日志。"}</span>}
                    </span>
                    {!wholeDayOnly && <span className="internal-link-result-action">插入</span>}
                  </button>
                  {candidate.context && <button type="button" className="internal-link-expand" title={toggle} aria-label={toggle}
                    aria-controls={id} aria-expanded={showContext} disabled={!canChoose} onClick={() => setExpanded(showContext ? null : index)}>
                    {showContext ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>}
                  {wholeDayOnly && <button type="button" className="internal-link-whole-day" disabled={!canChoose}
                    onClick={() => void chooseCandidate({ kind: "day", date: candidate.date, heading: null, preview: "", targetVersion: candidate.targetVersion })}>
                    链接整篇日志
                  </button>}
                </div>;
              })}
        <div ref={sentinelRef} className="internal-link-load-sentinel" aria-hidden="true" />
      </div>
      {results.length > 0 && <div className="internal-link-results-status" role={error || moreError || selectionError ? "alert" : "status"}>
        {error ? <><span>{error} 已保留上次结果，请重试后选择。</span><button type="button" onClick={searchNow}>重试</button></>
          : verifying ? "正在核对目标…"
          : selectionError ? selectionError
          : moreError ? <><span>未能加载更多，已保留现有结果。</span><button type="button" onClick={() => void loadMore()}>重试</button></>
            : loading ? "正在更新结果…" : loadingMore ? "正在加载更多…" : <span>{query.trim() || date ? (hasMore ? `已显示 ${results.length} 个匹配项，向下滚动查看更多` : `找到 ${results.length} 个匹配项`) : "最近的日志与小节"}</span>}
      </div>}
  </Dialog>;
}
