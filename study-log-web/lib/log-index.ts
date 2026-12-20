import { createHash } from "node:crypto";
import { atxHeadingText, findRootAtxHeadings, stripTrailingStructuralSeparator } from "./day-content.ts";
import { normalizeLogHeadingDate } from "./study-date.ts";

export type RootHeadings = ReturnType<typeof findRootAtxHeadings>;
interface DayRange {
  date: string;
  start: number;
  end: number;
  bodyEnd: number;
  headings: Omit<RootHeadings[number], "text">[];
}

const cache = new Map<string, { digest: string; days: DayRange[]; weight: number }>();
const MAX_FILES = 256;
const MAX_HEADINGS = 100_000;
let totalWeight = 0;

// Recheck the bytes even when a sync client preserves size and mtime. Retain
// dates and offsets only. Never keep source files or parsed Markdown trees.
export function indexLogFile(filePath: string, content: string): readonly DayRange[] {
  const digest = createHash("sha256").update(content, "utf16le").digest("hex");
  const hit = cache.get(filePath);
  if (hit) {
    cache.delete(filePath);
    if (hit.digest === digest) {
      cache.set(filePath, hit);
      return hit.days;
    }
    totalWeight -= hit.weight;
  }

  const separators = new Set<number>();
  const headings = findRootAtxHeadings(content, undefined, separators);
  const days: DayRange[] = [];
  let startLine = 1;
  for (const marker of headings) {
    const date = marker.level === 2 && normalizeLogHeadingDate(marker.text);
    if (date) {
      const previous = days.at(-1);
      if (previous) previous.end = marker.start;
      startLine = marker.line;
      days.push({ date, start: marker.start, end: content.length, bodyEnd: 0, headings: [] });
    }
    const day = days.at(-1);
    if (day) day.headings.push({ level: marker.level, line: marker.line - startLine + 1,
      start: marker.start - day.start, end: marker.end - day.start });
  }
  for (const day of days) {
    const body = content.slice(day.start, day.end).trimEnd();
    // A literal "---" in a list, a code block or a setext heading is content.
    const offset = day.start + body.length - 3;
    day.bodyEnd = separators.has(offset) ? offset :
      body.endsWith("---") ? day.start + stripTrailingStructuralSeparator(body).length : day.start + body.length;
  }
  const weight = headings.length;
  if (weight <= MAX_HEADINGS) {
    while (cache.size && (cache.size >= MAX_FILES || totalWeight + weight > MAX_HEADINGS)) {
      const oldest = cache.keys().next().value!;
      totalWeight -= cache.get(oldest)!.weight;
      cache.delete(oldest);
    }
    cache.set(filePath, { digest, days, weight });
    totalWeight += weight;
  }
  return days;
}

export function dayHeadings(body: string, day: DayRange): RootHeadings {
  const headings: RootHeadings = [];
  for (const marker of day.headings) {
    const text = atxHeadingText(body.slice(marker.start, marker.end));
    if (text !== undefined) headings.push({ ...marker, end: Math.min(marker.end, body.length), text });
  }
  return headings;
}
