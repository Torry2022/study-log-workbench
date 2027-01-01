"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import { Segmented, type ConfirmationOptions } from "@study-log/ui";
import { buildDiffRows, type DiffSide } from "@/lib/backup-diff";
import { compareRevision, takeChanges } from "@/lib/revision-diff";
import "@/app/backup.css";

export type Ask = (options: ConfirmationOptions) => Promise<boolean>;
export function useRevisionPreview(confirm: Ask) {
  const [state, setState] = useState<"closed" | "open" | "edited" | "applying">("closed");
  async function canLeave() {
    if (state === "applying") return false;
    return state !== "edited" || await confirm({ title: "放弃预览中的编辑？", message: "手动修改的预览尚未带回编辑区，原稿不受影响。", confirmLabel: "放弃预览", tone: "danger" });
  }
  return { active: state !== "closed", setState, canLeave, confirm };
}

interface Props {
  current: string;
  incoming: string;
  currentLabel: string;
  incomingLabel: string;
  base?: string;
  disabled?: boolean;
  actions: ReactNode;
  conflictReview?: boolean;
  previewState: ReturnType<typeof useRevisionPreview>;
  onApply?: (body: string) => Promise<void>;
}

function Line({ side }: { side: DiffSide }) {
  return <>{side.segments?.map((segment, i) =>
    segment.changed ? <mark key={i}>{segment.value}</mark> : segment.value) ?? side.text}</>;
}

function Pair({ current, incoming, changed, only }: { current: string; incoming: string; changed: boolean; only: string }) {
  const left = current.replace(/^\n+/, ""), right = incoming.replace(/^\n+/, "");
  const rows = changed && left && right && left.length + right.length < 8000
    ? buildDiffRows(left, right) : null;
  function render(key: "current" | "historical", text: string) {
    const lines = rows?.flatMap(row => row[key] ? [row[key]] : []);
    return <pre className={key}>{only && text && <span className="revision-only">仅见于{only}</span>}{!text ? <span className="revision-gap">无此内容</span>
      : lines?.length ? lines.map((line, i) => <span key={i}>{i > 0 && "\n"}<Line side={line} /></span>) : text}</pre>;
  }
  return <div className="revision-pair" data-only={only ? (left ? "current" : "incoming") : undefined}>{render("current", left)}{render("historical", right)}</div>;
}

export function BackupDiffViewer({ current, incoming, currentLabel, incomingLabel, base, disabled,
  actions, previewState, onApply, conflictReview }: Props) {
  const [side, setSide] = useState("incoming");
  const [full, setFull] = useState(false);
  const [chosen, setChosen] = useState(new Set<number>());
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, number>());
  const parts = useMemo(() => compareRevision(current, incoming, base), [current, incoming, base]);
  const count = parts.filter(part => part.changed).length;
  const previewing = result !== null;
  const showBase = side === "base" && base !== undefined;
  const mode = full ? "full" : "changes";
  const labels: [string, string][] = [["current", currentLabel], ["incoming", incomingLabel]];
  if (base !== undefined) labels.push(["base", "编辑前"]);

  function switchView(next: string, nextMode = mode) {
    const el = scroll.current;
    if (el) positions.current.set(side + mode, el.scrollTop);
    const top = el?.getBoundingClientRect().top ?? 0;
    const anchor = el && next !== "base" && !showBase
      ? Array.from(el.querySelectorAll<HTMLElement>(".revision-part")).find(row => row.getBoundingClientRect().bottom > top)
      : undefined;
    const offset = top - (anchor?.getBoundingClientRect().top ?? top);
    setSide(next); setFull(nextMode === "full");
    requestAnimationFrame(() => {
      if (!scroll.current) return;
      if (anchor?.isConnected) {
        const bounds = anchor.getBoundingClientRect();
        scroll.current.scrollTop += bounds.top - scroll.current.getBoundingClientRect().top + Math.min(offset, bounds.height / 2);
      } else scroll.current.scrollTop = positions.current.get(next + nextMode) ?? 0;
    });
  }

  function preview() {
    if (scroll.current) positions.current.set(side + mode, scroll.current.scrollTop);
    setResult(takeChanges(parts, chosen));
    previewState.setState("open");
  }
  async function apply() {
    if (applying || result === null || !onApply) return;
    if (conflictReview && result !== incoming &&
        parts.some((p, i) => p.changed && p.origin !== "saved" && !chosen.has(i)) &&
        !await previewState.confirm({ title: "替换本机草稿？", message: "还有未选取的本机修改。带回后，本机草稿将以预览为准，已保存的日志保持不变。", confirmLabel: "替换草稿", tone: "danger" })) return;
    previewState.setState("applying"); setApplying(true); setError("");
    try { await onApply(result); }
    catch (cause) { previewState.setState("edited"); setError(cause instanceof Error ? cause.message : "无法带回编辑，请重新核对。"); }
    finally { setApplying(false); }
  }
  const origins = { local: "本机改动", saved: "另一端改动", both: "两边都有改动", unknown: "" };
  return <div className="backup-diff-viewer" data-side={side}>
    {previewing ? <>
      <div className="revision-notice">已选 {chosen.size} 处。可直接修改预览，带回编辑后仍需保存。</div>
      <textarea aria-label="编辑结果" className="revision-result" value={result} spellCheck={false}
        readOnly={applying} onChange={event => { setResult(event.target.value); previewState.setState("edited"); }} />
      {error && <p className="backup-dialog-error" role="alert">{error}</p>}
      <footer className="revision-actions">
        <button type="button" className="button secondary" disabled={applying} onClick={async () => {
          if (!(await previewState.canLeave())) return;
          setError(""); setResult(null); previewState.setState("closed"); switchView(side);
        }}>返回对比</button>
        <button type="button" className="button primary" disabled={disabled || applying || result === current}
          onClick={() => void apply()}>{applying ? "核对中" : "带回编辑"}</button>
      </footer>
    </> : <>
      <div className="revision-bar">
        <div className="revision-tools">
          <span>{count ? count + " 处变化" : "正文相同"}</span>
          {base !== undefined && <button type="button" className="button ghost revision-base" aria-pressed={showBase}
            onClick={() => switchView(showBase ? "incoming" : "base")}>{showBase ? "返回对比" : "编辑前"}</button>}
          {!showBase && <Segmented label="显示范围" value={mode} options={[["changes", "只看变化"], ["full", "全文"]]}
            onChange={next => switchView(side, next)} />}
        </div>
        <div className="revision-sides">
          <Segmented label="查看版本" value={side} options={labels} onChange={next => switchView(next)} />
        </div>
      </div>
      <div className="revision-head">{showBase ? <strong>编辑前</strong> : <><strong>{currentLabel}</strong><strong>{incomingLabel}</strong></>}</div>
      <div ref={scroll} className="backup-diff-scroll" tabIndex={0} aria-label="正文对比">
        {showBase ? <pre className="revision-original">{base || "正文为空"}</pre> :
          parts.map((part, i) => {
            const context = parts[i-1]?.changed || parts[i+1]?.changed;
            if (!full && count && !part.changed && !context) return null;
            const id = "第 " + (i+1) + " 段";
            const origin = origins[part.origin];
            return <section className="revision-part" data-changed={part.changed} key={i}>
              {part.changed && <label className="revision-choice">
                {onApply && <input type="checkbox" checked={chosen.has(i)} disabled={disabled}
                  aria-label={(part.incoming ? "采用" + incomingLabel : "移除此处") + "，" + (part.section || id)}
                  onChange={() => setChosen(old => {
                    const next = new Set(old);
                    if (next.has(i)) next.delete(i); else next.add(i);
                    return next;
                  })} />}
                <strong>{part.section || "正文"}</strong>
                {origin && <span>{origin}</span>}
                {part.current.trimStart() === part.incoming.trimStart() && <span>段前空白有变化</span>}
                {onApply && <span>{!part.incoming ? "移除此处" : "采用" + incomingLabel}</span>}
              </label>}
              <Pair current={part.current} incoming={part.incoming} changed={part.changed}
                only={!part.incoming ? currentLabel : !part.current ? incomingLabel : ""} />
            </section>;
          })}
      </div>
      <footer className="revision-actions">
        {actions}
        {onApply && <button type="button" className="button primary" disabled={disabled || !count}
          onClick={preview}>预览结果{chosen.size > 0 && "（" + chosen.size + "）"}</button>}
      </footer>
    </>}
  </div>;
}
