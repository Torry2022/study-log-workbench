import { findRootAtxHeadings } from "./day-content.ts";
import { stripMarkdownInline } from "./markdown-outline.ts";
import { dayFingerprint } from "./search-fingerprint.ts";
import { searchExcerpt } from "./search-preview.ts";

interface SearchDay {
  date: string;
  content: string;
  outline?: ReturnType<typeof findRootAtxHeadings>;
}

interface SectionPreview {
  date: string;
  dayFingerprint: string;
  sectionIndex: number;
  heading?: string;
  matches: string[];
  hitLine: number;
  hitCount: number;
  sourceOnly: boolean;
}

// Preserve literal search, including destinations, but prefer a readable hit.
// Keep literal code intact. A link label and its destination are different targets.
export function readableLine(line: string): string {
  return line.replace(/^ {0,3}#{1,6}[ \t]+/, "")
    .replace(/`+[^`]*`+|!?\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)|<!--.*?-->|<\/?[A-Za-z][^>]*>/g,
      (part, label) => part.startsWith("`") ? part.replace(/^`+|`+$/g, "") : label ?? "");
}

export function sectionPreviews(
  blocks: readonly SearchDay[], query: string, options: { ignoreCase?: boolean; headingsOnly?: boolean; preferBody?: boolean } = {}
): SectionPreview[] {
  const fold = options.ignoreCase !== false;
  const normalize = (s: string) => fold ? s.toLowerCase() : s;
  const needle = normalize(query.trim());
  if (!needle) return [];
  const results: SectionPreview[] = [];
  for (const { date, content, outline } of blocks) {
    const headings = outline?.filter(h => h.level === 3) ?? findRootAtxHeadings(content, 3);
    const lines = content.split(/\r?\n/);
    let sectionIndex = -1;
    let hit: SectionPreview | undefined;
    let fingerprint: string | undefined;
    let fence = "";
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isHeading = headings[sectionIndex + 1]?.line === i + 1;
      if (isHeading) {
        sectionIndex++;
        hit = undefined;
      }
      if (options.headingsOnly && !isHeading) continue;
      const delimiter = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
      const inCode = !!fence;
      if (delimiter && !fence) fence = delimiter[1];
      else if (delimiter && delimiter[1].startsWith(fence) && !delimiter[2].trim()) fence = "";
      if (!normalize(line).includes(needle)) continue;
      if (hit) {
        hit.hitCount++;
        // Link pickers show the title separately. Prefer a matching sentence below it.
        if (!hit.sourceOnly && !(options.preferBody && hit.hitLine === headings[sectionIndex]?.line)) continue;
      }
      const visible = inCode ? (fence ? line : "") : delimiter ? "" : readableLine(line);
      const sourceOnly = !normalize(visible).includes(needle);
      if (hit && sourceOnly) continue;
      const heading = headings[sectionIndex];
      const title = heading && stripMarkdownInline(heading.text).replace(/^\d+\.\s+/, "").trim();
      let excerpt = searchExcerpt((sourceOnly ? line : visible).trim(), needle, fold);
      if (isHeading && title && normalize(title).includes(needle)) {
        const end = headings[sectionIndex + 1]?.line ?? lines.length + 1;
        for (let j = i + 1; j < end - 1; j++) {
          const body = lines[j].trim();
          if (!body || /^(?:`{3,}|~{3,}|!\[|---$)/.test(body)) continue;
          const text = readableLine(body).trim();
          if (!text) continue;
          excerpt = searchExcerpt(text, normalize(text).includes(needle) ? needle : "", fold);
          break;
        }
      }
      if (!hit) {
        fingerprint ??= dayFingerprint(content);
        hit = { date, dayFingerprint: fingerprint, sectionIndex, heading: title || undefined,
          matches: [excerpt], hitLine: i + 1, hitCount: 1, sourceOnly };
        results.push(hit);
      } else {
        hit.matches = [excerpt];
        hit.hitLine = i + 1;
        hit.sourceOnly = false;
      }
    }
  }
  return results.sort((a, b) => b.date.localeCompare(a.date));
}
