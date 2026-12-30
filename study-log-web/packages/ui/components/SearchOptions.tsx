"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

const BATCH_SIZE = 40;

// Keep the complete result set available for keyboard selection and filtering.
// The button also works without IntersectionObserver or a pointing device.
export function useResultBatch(count: number, filter: string, activeIndex = -1,
  resume?: { start: number; limit: number }) {
  const [batch, setBatch] = useState(() => ({ filter, size: resume?.limit || BATCH_SIZE,
    restoredEnd: resume ? resume.start > 0 : undefined }));
  const [target, setTarget] = useState<HTMLButtonElement | null>(null);
  const anchor = useRef<{ row: Element; top: number } | null>(null);
  // ArrowUp on the first item wraps to the oldest entry. Grow from that end
  // without mounting years of intervening results in a single keypress.
  // A click in the latter half of a long list may still be in a batch loaded from the top.
  const restored = batch.filter === filter && batch.restoredEnd !== undefined &&
    (batch.restoredEnd ? activeIndex >= count - batch.size : activeIndex < batch.size);
  const reverse = restored ? batch.restoredEnd : activeIndex > count / 2;
  const required = reverse ? count - activeIndex : activeIndex + 1;
  const limit = Math.min(count, Math.max(required, batch.filter === filter ? batch.size : BATCH_SIZE));
  const more = useCallback(() => {
    const row = reverse && target?.nextElementSibling;
    if (row) anchor.current = { row, top: row.getBoundingClientRect().top };
    setBatch({ filter, size: limit + BATCH_SIZE, restoredEnd: restored ? reverse : undefined });
  }, [filter, limit, restored, reverse, target]);

  useLayoutEffect(() => {
    const saved = anchor.current;
    if (saved?.row.parentElement) {
      saved.row.parentElement.scrollTop += saved.row.getBoundingClientRect().top - saved.top;
    }
    anchor.current = null;
  }, [limit]);

  useEffect(() => {
    if (!target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(item => item.isIntersecting)) more();
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [more, target]);

  return { limit, start: reverse ? count - limit : 0, moreButton: limit < count ? (
    <button ref={setTarget} className="button secondary result-more" type="button" onClick={more}>显示更多</button>
  ) : null };
}

interface SearchOptionsProps {
  options: ReadonlyArray<{ label: string; detail: string }>;
  activeIndex: number;
  query: string;
  ignoreCase: boolean;
  disabled?: boolean;
  onSelect: (index: number) => void;
}

export function SearchOptions({ options, activeIndex, query, ignoreCase, disabled, onSelect }: SearchOptionsProps) {
  const { start, limit, moreButton } = useResultBatch(options.length, query, activeIndex);
  const needle = ignoreCase ? query.toLowerCase() : query;
  return <>
    {start > 0 && moreButton}
    {options.slice(start, start + limit).map(({ label, detail }, offset) => {
      const index = start + offset;
      const matchAt = (ignoreCase ? detail.toLowerCase() : detail).indexOf(needle);
      const end = matchAt + query.length;
      return <button key={label} id={`search-candidate-${index}`} type="button" role="option"
        className={`result-item${index === activeIndex ? " keyboard-active" : ""}`}
        aria-selected={index === activeIndex} aria-posinset={index + 1} aria-setsize={options.length}
        data-search-candidate-index={index} disabled={disabled} onClick={() => onSelect(index)}>
        <strong>{label}</strong>
        <span>{matchAt >= 0 && needle ? <>{detail.slice(0, matchAt)}<mark>{detail.slice(matchAt, end)}</mark>{detail.slice(end)}</> : detail}</span>
      </button>;
    })}
    {start === 0 && moreButton}
  </>;
}
