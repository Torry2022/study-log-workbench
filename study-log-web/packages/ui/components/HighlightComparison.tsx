"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Segmented } from "./Controls";

function markedText(original: string, highlighted: string) {
  if (original === highlighted) return highlighted || " ";
  const parts: ReactNode[] = [];
  let start = 0;
  let source = 0;
  for (let i = 0; i < highlighted.length; i++) {
    if (highlighted[i] === original[source]) source++;
    else if (highlighted.startsWith("**", i)) {
      parts.push(highlighted.slice(start, i), <span className="diff-bold-token" key={i}>**</span>);
      start = i + 2;
      i++;
    }
  }
  parts.push(highlighted.slice(start));
  return parts;
}

export function HighlightComparison({ original, highlighted, labels }: {
  original: string; highlighted: string; labels: readonly [string, string];
}) {
  const [side, setSide] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const source = original.split(/\r?\n/);
  const result = highlighted.split(/\r?\n/);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
    setSide(1);
  }, [original, highlighted]);

  return <div className="highlight-comparison" data-side={side}>
    <Segmented label="查看版本" value={side} options={[[0, labels[0]], [1, labels[1]]]} onChange={setSide} />
    <div className="highlight-comparison-scroll" ref={scroller} role="table" aria-label="文本对照" tabIndex={0}>
      <div className="diff-pair diff-head" role="row">
        {labels.map(label => <div key={label} role="columnheader">{label}</div>)}
      </div>
      {Array.from({ length: Math.max(source.length, result.length) }, (_, index) => {
        const before = source[index] ?? "";
        const after = result[index] ?? "";
        return <div className={before === after ? "diff-pair" : "diff-pair changed"} key={index} role="row">
          <div className="diff-line" role="cell">
            <span className="diff-line-number" aria-hidden>{index + 1}</span>
            <code>{before || " "}</code>
          </div>
          <div className="diff-line" role="cell">
            <span className="diff-line-number" aria-hidden>{index + 1}</span>
            <code>{markedText(before, after)}</code>
          </div>
        </div>;
      })}
    </div>
  </div>;
}
