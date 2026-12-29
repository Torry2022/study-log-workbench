import { findRootAtxHeadings, toEditableDayBody } from "./day-content.ts";
import { sectionPreviews } from "./search-sections.ts";

export type SearchPreview = Pick<ReturnType<typeof sectionPreviews>[number], "date" | "matches"> &
  Partial<ReturnType<typeof sectionPreviews>[number]>;
export type SearchSelection = SearchPreview & { query: string; ignoreCase: boolean; scope: "all" | "heading" };

export interface ReadingHit {
  line: number;
  raw: string;
  heading?: string;
}

// Search uses the saved Markdown (including the date). ReactMarkdown renders
// only the editable body, which may itself be an unsaved draft.
export function locateSearchHits(saved: string, body: string, search: SearchSelection) {
  const original = saved.replace(/\r\n?/g, "\n");
  const savedBody = toEditableDayBody(search.date, original);
  const prefix = savedBody ? original.slice(0, original.lastIndexOf(savedBody)) : original;
  const offset = prefix.split("\n").length - 1;
  const current = body.replace(/\r\n?/g, "\n");
  const content = current === savedBody ? original : prefix + current;
  const outline = findRootAtxHeadings(content, 3);
  const headingsOnly = search.scope === "heading";
  const sections = sectionPreviews([{ date: search.date, content, outline }], search.query,
    { ignoreCase: search.ignoreCase, headingsOnly });

  // A line number alone is unsafe if another window has saved this day.
  // Accept a moved result only when its title and excerpt still identify it.
  let selected = sections[0]; // Older servers return a single result per day.
  if (search.sectionIndex !== undefined) {
    const matches = sections.filter(section => {
      if (section.heading !== search.heading) return false;
      if (search.dayFingerprint === section.dayFingerprint) {
        return section.sectionIndex === search.sectionIndex && section.hitLine === search.hitLine;
      }
      return section.matches[0] === search.matches[0];
    });
    if (matches.length !== 1) return null;
    selected = matches[0];
  }
  if (!selected) return null;

  const titles = new Map(sections.map(section => [section.sectionIndex, section.heading]));
  const fold = (text: string) => search.ignoreCase ? text.toLowerCase() : text;
  const needle = fold(search.query.trim());
  let sectionIndex = -1;
  const hits: ReadingHit[] = [];
  for (const [index, raw] of content.split("\n").entries()) {
    const heading = outline[sectionIndex + 1]?.line === index + 1;
    if (heading) sectionIndex++;
    if ((headingsOnly && !heading) || !fold(raw).includes(needle)) continue;
    hits.push({ line: index + 1 - offset, raw, heading: titles.get(sectionIndex) });
  }
  const initial = hits.findIndex(hit => hit.line === selected.hitLine - offset);
  return initial < 0 ? null : { hits, initial };
}
