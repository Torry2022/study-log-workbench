"use client";

import { cloneElement, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactElement, type RefAttributes } from "react";

/** Animate the existing feedback row so its siblings follow the same height change. */
export function InlineStatus({ show, children }: { show: boolean; children: ReactElement<HTMLAttributes<HTMLElement> & RefAttributes<HTMLElement>> }) {
  const [present, setPresent] = useState(show);
  const element = useRef<HTMLElement>(null);
  const content = useRef(children);
  const interrupted = useRef<Keyframe | null>(null);
  if (show) content.current = children;

  useLayoutEffect(() => {
    if (show && !present) { setPresent(true); return; }
    const node = element.current;
    if (!node) return;
    node.inert = !show;
    node.toggleAttribute("data-inline-status-closing", !show);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (!show) setPresent(false);
      return;
    }
    const style = getComputedStyle(node);
    const full = { height: `${node.getBoundingClientRect().height}px`, opacity: 1,
      paddingTop: style.paddingTop, paddingBottom: style.paddingBottom,
      marginTop: style.marginTop, marginBottom: style.marginBottom,
      borderTopWidth: style.borderTopWidth, borderBottomWidth: style.borderBottomWidth,
      overflow: "hidden", boxSizing: "border-box", minHeight: "0px" };
    const gap = node.parentElement ? parseFloat(getComputedStyle(node.parentElement).rowGap) || 0 : 0;
    const collapsed = { ...full, height: "0px", opacity: 0, paddingTop: "0px", paddingBottom: "0px",
      marginTop: "0px", marginBottom: `${-gap}px`, borderTopWidth: "0px", borderBottomWidth: "0px" };
    const from = interrupted.current || (show ? collapsed : full);
    interrupted.current = null;
    const animation = node.animate([from, show ? full : collapsed], {
      duration: 180, easing: "ease-in-out", fill: "both"
    });
    animation.onfinish = () => { if (show) animation.cancel(); else setPresent(false); };
    return () => {
      if (animation.playState === "running") {
        const current = getComputedStyle(node);
        interrupted.current = { ...full, height: `${node.getBoundingClientRect().height}px`, opacity: current.opacity,
          paddingTop: current.paddingTop, paddingBottom: current.paddingBottom,
          marginTop: current.marginTop, marginBottom: current.marginBottom,
          borderTopWidth: current.borderTopWidth, borderBottomWidth: current.borderBottomWidth };
      }
      animation.cancel();
    };
  }, [show, present]);

  if (!show && !present) return null;
  return cloneElement(content.current, { ref: element });
}
