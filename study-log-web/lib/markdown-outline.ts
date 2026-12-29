import { normalizeLogHeadingDate } from "./study-date.ts";
import { findRootAtxHeadings } from "./day-content.ts";

export interface MarkdownHeading {
  id: string;
  level: number;
  text: string;
  line: number;
}

export function stripMarkdownInline(value: string): string {
  return value
    .replace(/!\[([^\]]*)]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)]\([^)]+\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/<\/?[^>]+>/g, "")
    .replace(/[*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function slugifyHeading(text: string): string {
  const slug = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[`*_~()[\]{}<>，。、“”‘’：；！？]/g, "")
    .replace(/\s+/g, "-")
    .replace(/[^\w\u3400-\u9fff-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return slug || "section";
}

export function buildMarkdownOutline(markdown: string, markers = findRootAtxHeadings(markdown)): MarkdownHeading[] {
  const used = new Map<string, number>();
  const headings: MarkdownHeading[] = [];
  for (const heading of markers) {
    const text = stripMarkdownInline(heading.text);
    if (!text || normalizeLogHeadingDate(text)) continue;

    const baseId = slugifyHeading(text);
    const count = used.get(baseId) || 0;
    used.set(baseId, count + 1);
    headings.push({
      id: count === 0 ? baseId : `${baseId}-${count + 1}`,
      level: heading.level,
      text,
      line: heading.line
    });
  }

  return headings;
}
