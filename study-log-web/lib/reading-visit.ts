import type { ReadingAnchor, ReadingMode } from "./reading-position";
import type { ReadingHit, SearchPreview, SearchSelection } from "./search-reading";

export interface SearchListVisit {
  query: string;
  ignoreCase: boolean;
  headingsOnly: boolean;
  results: SearchPreview[];
  index: number;
  scroll: number;
  batch: { start: number; limit: number };
}

// Position before paint, including background WebViews where a frame callback
// may be throttled. Follow only layout changes until the reader takes over.
export function followReadingLayout(preview: HTMLElement | null, toolbar: HTMLElement | null, place: () => void) {
  const controller = new AbortController();
  const { signal } = controller;
  const observer = new ResizeObserver(place);
  function stop() {
    controller.abort();
    observer.disconnect();
    clearTimeout(timeout);
  }
  const timeout = window.setTimeout(stop, 5000);
  for (const event of ["pointerdown", "wheel", "keydown", "touchstart"]) {
    window.addEventListener(event, stop, { signal, capture: true, passive: true });
  }
  if (preview) {
    observer.observe(preview);
    preview.addEventListener("load", place, { signal, capture: true });
  }
  if (toolbar) observer.observe(toolbar);
  document.fonts.addEventListener("loadingdone", place, { signal });
  place();
  return stop;
}

function sentence(link: HTMLAnchorElement) {
  return (link.closest("p,li,td,blockquote") || link).textContent?.trim() || "";
}

export function captureLink(link: HTMLAnchorElement, preview: HTMLElement) {
  return {
    href: link.getAttribute("href") || "",
    index: [...preview.querySelectorAll("a[data-internal-link]")].indexOf(link),
    sentence: sentence(link),
    top: link.getBoundingClientRect().top
  };
}

export function findVisitLink(point: NonNullable<ReaderVisit["link"]>, preview: HTMLElement, sameVersion: boolean) {
  const links = [...preview.querySelectorAll<HTMLAnchorElement>("a[data-internal-link]")];
  const matches = (link: HTMLAnchorElement) => link.getAttribute("href") === point.href && sentence(link) === point.sentence;
  if (sameVersion && links[point.index] && matches(links[point.index])) return links[point.index];
  const candidates = links.filter(matches);
  return candidates.length === 1 ? candidates[0] : undefined;
}

export interface ReaderVisit {
  mode: ReadingMode;
  reading: boolean;
  anchor: ReadingAnchor;
  version: string | null;
  link?: { href: string; index: number; sentence: string; top: number };
  search: SearchSelection | null;
  hit?: ReadingHit;
  source?: boolean;
}

export const returnLabels = {
  search: "返回搜索结果", log: "返回链接前位置", qa: "返回问答", notes: "返回随记", stats: "返回统计", favorites: "返回收藏"
};
export type ReadingOrigin = keyof typeof returnLabels;

// Only the opaque position in browser history leaves this tab's React tree.
export interface ReadingVisit {
  from?: ReadingOrigin;
  reader?: ReaderVisit;
  results?: SearchListVisit;
  scroll?: number;
}
