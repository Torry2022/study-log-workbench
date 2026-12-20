// Keep the selected match in view while late images and fonts settle. A render
// can replace the original mark, so resolve it against the active preview.
export function trackSearchHit(
  preview: { readonly current: HTMLElement | null },
  position: (hit: HTMLElement) => void,
  located: (found: boolean) => void,
  clear: () => void
) {
  const controller = new AbortController();
  const { signal } = controller;
  let observer: ResizeObserver | undefined;
  let timeout: number | undefined;
  const stop = () => {
    observer?.disconnect();
    controller.abort();
  };
  const place = () => {
    const hit = preview.current?.querySelector<HTMLElement>("mark.search-hit-highlight");
    if (!hit || signal.aborted) return false;
    position(hit);
    if (hit.closest("pre, table")) {
      hit.scrollIntoView({ block: "nearest", inline: "center", behavior: "instant" });
    }
    return true;
  };

  const frame = requestAnimationFrame(() => {
    const found = place();
    located(found);
    if (!found || !preview.current) { clear(); return; }
    observer = new ResizeObserver(place);
    observer.observe(preview.current);
    // A code font may change the line width without resizing the preview.
    if (document.fonts.status === "loading") void document.fonts.ready.then(place);
    window.addEventListener("wheel", stop, { passive: true, signal });
    window.addEventListener("touchstart", stop, { passive: true, signal });
    window.addEventListener("pointerdown", stop, { passive: true, signal });
    window.addEventListener("keydown", event => {
      if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) stop();
    }, { signal });
    timeout = window.setTimeout(() => { stop(); clear(); }, 5000);
  });
  return () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timeout);
    stop();
  };
}
