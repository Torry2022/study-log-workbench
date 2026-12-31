import { getDay, listSavedDayContents } from "./log-store.ts";
import { sourceDigest } from "./log-index.ts";
import { buildMarkdownOutline } from "./markdown-outline.ts";
import { readableLine, sectionPreviews } from "./search-sections.ts";
import { searchExcerpt } from "./search-preview.ts";
import { isValidLogDate } from "./study-date.ts";
import type { InternalLinkCandidate } from "./internal-links.ts";

type Hit = ReturnType<typeof sectionPreviews>[number];
type Day = Awaited<ReturnType<typeof listSavedDayContents>>[number];
type Passages = { markers: Day["outline"]; lines: string[]; targetVersion?: string };

export async function verifyInternalLinkTarget(date: string, version: string): Promise<boolean> {
  const day = await getDay(date);
  return day.exists && sourceDigest(day.content) === version;
}

// Use the search hit for the short extract and expand only within its own section.
function passage({ markers, lines, targetVersion }: Passages, sectionIndex?: number, hit?: Hit) {
  const index = sectionIndex ?? hit?.sectionIndex ?? -1;
  const start = index < 0 ? 1 : markers[index].line;
  const end = index < 0 && !hit ? lines.length : (markers[index + 1]?.line ?? lines.length + 1) - 1;
  let center = Math.max(start, (hit?.hitLine ?? 1) - 1);
  // A title hit uses the first readable body line, which may follow images or spacing.
  if (!hit || hit.hitLine <= start) {
    while (center < end && (!lines[center].trim() || /^(?:`{3,}|~{3,}|!\[|---$)/.test(lines[center].trim()))) center++;
  }
  const from = Math.max(start, center - 4);
  const anchor = (hit?.matches[0] || "").replace(/^…|…$/g, "").replace(/\s+/g, " ");
  const text = lines.slice(from, Math.min(end, center + 6))
    .map((line, i) => {
      const visible = readableLine(line);
      // Literal code and link destinations can look like markup.
      return from + i === center && !visible.replace(/\s+/g, " ").includes(anchor) ? line : visible;
    })
    .join(" ").replace(/\s+/g, " ").trim();
  const preview = hit?.matches[0] || searchExcerpt(text, "", false);
  if (!targetVersion) return { preview };
  const context = searchExcerpt(text, text.includes(anchor) ? anchor : "", false, 120, 170);
  return { preview, targetVersion, context: context && context !== preview ? context : undefined };
}

export async function searchInternalLinkCandidates(
  query: string,
  limit = 40,
  options: { ignoreCase?: boolean; headingsOnly?: boolean; date?: string; offset?: number; editor?: boolean } = {}
): Promise<InternalLinkCandidate[]> {
  if (options.date && !isValidLogDate(options.date)) throw new Error("日期无效，请选择有效日期");
  const normalize = (text: string) => options.ignoreCase === false ? text : text.toLowerCase();
  const needle = normalize(query.trim());
  const safeLimit = Number.isFinite(limit) ? Math.min(Math.max(Math.trunc(limit), 1), 81) : 40;
  const offset = Number.isSafeInteger(options.offset) && options.offset! > 0 ? options.offset! : 0;
  // A normalized date need not be written with zero padding in the source.
  const blocks = await listSavedDayContents(/^[\d-]*$/.test(needle) ? undefined : needle);
  const scored: Array<{ day: Day; hit?: Hit; candidate: InternalLinkCandidate; score: number }> = [];

  for (const day of blocks.reverse()) {
    const { date, content, outline } = day;
    if (options.date && date !== options.date) continue;
    const hits = sectionPreviews([day], query, { ...options, preferBody: true });
    const dateMatch = date.includes(needle);
    if (!dateMatch && !hits.length) continue;
    if (!options.headingsOnly) {
      const score = date === needle ? 110 : date.startsWith(needle) ? 85 : dateMatch ? 70 : 30;
      scored.push({ day, hit: dateMatch ? undefined : hits[0], score,
        candidate: { kind: "day", date, heading: null, preview: "" } });
    }

    const bySection = new Map(hits.map(hit => [hit.sectionIndex, hit]));
    const headings = buildMarkdownOutline(content, outline).filter(item => item.level === 3);
    const byLine = new Map(headings.map(item => [item.line, item]));
    // A generated slug can collide with another ID or a title in an older reader.
    const owners = new Map<string, number>();
    const titles = new Set<string>();
    const duplicates = new Set<string>();
    for (const item of headings) {
      if (titles.has(item.text)) duplicates.add(item.text);
      titles.add(item.text);
      for (const key of [item.id, item.text, item.text.replace(/^\d+[.、)]\s*/, "")]) {
        if (!owners.has(key)) owners.set(key, item.line);
        else if (owners.get(key) !== item.line) owners.set(key, -1);
      }
    }
    const sections = outline.filter(item => item.level === 3);
    for (const [sectionIndex, marker] of sections.entries()) {
      const hit = bySection.get(sectionIndex);
      if (!dateMatch && !hit) continue;
      const item = byLine.get(marker.line);
      const heading = item?.text.replace(/^\d+\.\s+/, "").trim();
      if (!item || !heading) continue;
      const unsupported = /[#|\]]/.test(heading);
      const headingId = owners.get(heading) === item.line ? undefined : item.id;
      const ambiguous = duplicates.has(item.text) || owners.get(headingId || heading) !== item.line;
      if (!options.editor && (ambiguous || unsupported)) continue;
      const title = normalize(heading);
      const score = title === needle ? 105 : title.startsWith(needle) ? 90 : title.includes(needle) ? 80 :
        date === needle ? 75 : dateMatch ? 60 : 45;
      scored.push({ day, hit, score, candidate: {
        kind: "heading", date, heading, headingId, sectionIndex, preview: "",
        ambiguous: ambiguous || undefined, unsupported: unsupported || undefined
      } });
    }
    if (!needle && scored.length >= offset + safeLimit) break;
  }

  if (needle) scored.sort((a, b) => b.score - a.score);
  const pages = new Map<string, Passages>();
  return scored.slice(offset, offset + safeLimit).map(({ day, hit, candidate }) => {
    let page = pages.get(day.date);
    if (!page) {
      page = {
        markers: day.outline.filter(item => item.level === 3),
        lines: day.content.split(/\r?\n/),
        targetVersion: options.editor ? sourceDigest(day.content) : undefined
      };
      pages.set(day.date, page);
    }
    return { ...candidate, ...passage(page, candidate.sectionIndex, hit) };
  });
}
