import path from "node:path";
import { createHash } from "node:crypto";
import { atxHeadingText, findRootAtxHeadings, stripTrailingStructuralSeparator } from "./day-content.ts";
import { normalizeLogHeadingDate } from "./study-date.ts";

export type RootHeadings = ReturnType<typeof findRootAtxHeadings>;
export interface DayRange {
  date: string;
  start: number;
  end: number;
  bodyEnd: number;
  headings: Omit<RootHeadings[number], "text">[];
}

interface WorkspaceCache {
  files: Map<string, { digest: string; days: DayRange[]; weight: number }>;
  weight: number;
}

// Single-file reads and the scan fallback share a bounded working set per root.
// A bulk scan in one account must not evict individual files in every other one.
const workspaces = new Map<string, WorkspaceCache>();
const MAX_WORKSPACES = 8;
const MAX_FILES = 96;
const MAX_HEADINGS = 32_000;

function cacheFor(root: string): WorkspaceCache {
  const cache = workspaces.get(root) ?? { files: new Map(), weight: 0 };
  workspaces.delete(root);
  if (workspaces.size >= MAX_WORKSPACES) workspaces.delete(workspaces.keys().next().value!);
  workspaces.set(root, cache);
  return cache;
}

export function sourceDigest(content: string): string {
  return createHash("sha256").update(content, "utf16le").digest("hex");
}

// Retain dates and offsets only. Validate them against the actual bytes on use.
export function indexLogFile(filePath: string, content: string): readonly DayRange[] {
  const digest = sourceDigest(content);
  const cache = cacheFor(path.dirname(filePath));
  const hit = cache.files.get(filePath);
  if (hit) {
    cache.files.delete(filePath);
    if (hit.digest === digest) {
      cache.files.set(filePath, hit);
      return hit.days;
    }
    cache.weight -= hit.weight;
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
    while (cache.files.size && (cache.files.size >= MAX_FILES || cache.weight + weight > MAX_HEADINGS)) {
      const oldest = cache.files.keys().next().value!;
      cache.weight -= cache.files.get(oldest)!.weight;
      cache.files.delete(oldest);
    }
    cache.files.set(filePath, { digest, days, weight });
    cache.weight += weight;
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
