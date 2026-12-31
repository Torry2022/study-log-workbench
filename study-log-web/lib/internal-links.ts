import { isValidLogDate } from "./study-date.ts";
import type { MarkdownHeading } from "./markdown-outline.ts";

export interface InternalLinkCandidate {
  kind: "day" | "heading";
  date: string;
  heading: string | null;
  headingId?: string;
  preview: string;
  context?: string;
  sectionIndex?: number;
  targetVersion?: string;
  ambiguous?: boolean;
  unsupported?: boolean;
}

export function normalizeInternalLinkAlias(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function internalLinkHeadings(headings: readonly MarkdownHeading[], target: string): MarkdownHeading[] {
  const requested = target.trim();
  if (!requested) return [];
  const sections = headings.filter(heading => heading.level === 3);
  const titles = sections.filter(heading => heading.text === requested);
  // An unnumbered title can also be the slug of its first occurrence.
  if (titles.length > 1) return titles;
  const id = sections.find(heading => heading.id === requested);
  if (id) return [id];
  if (titles.length) return titles;
  const normalized = (value: string) => value.replace(/^\s*\d+\.\s+/, "").replace(/\s+/g, " ").trim();
  return sections.filter(heading => normalized(heading.text) === normalized(requested));
}

export function findInternalLinkHeading(headings: readonly MarkdownHeading[], target: string): MarkdownHeading | undefined {
  const matches = internalLinkHeadings(headings, target);
  return matches.length === 1 ? matches[0] : undefined;
}

export function buildInternalLinkMarkup(candidate: InternalLinkCandidate, alias = ""): string {
  if (candidate.ambiguous) throw new Error("小节标题重复，请改为引用整篇日志");
  if (!isValidLogDate(candidate.date)) throw new Error("内部链接日期无效");
  if (candidate.unsupported || (candidate.heading && /[#|\r\n\]]/.test(candidate.heading))) {
    throw new Error("目标标题包含内部链接不支持的字符");
  }
  if (candidate.headingId && (!candidate.heading || !/^[\w\u3400-\u9fff-]+$/u.test(candidate.headingId))) {
    throw new Error("目标小节标识无效");
  }
  const target = candidate.heading ? `${candidate.date}#${candidate.headingId || candidate.heading}` : candidate.date;
  const normalizedAlias = normalizeInternalLinkAlias(alias);
  if (/[|\]]/.test(normalizedAlias)) throw new Error("显示文字不能包含 | 或 ]");
  const defaultLabel = candidate.heading || candidate.date;
  const label = normalizedAlias || defaultLabel;
  const aliasPart = label !== (candidate.headingId || defaultLabel) ? `|${label}` : "";
  return `[[${target}${aliasPart}]]`;
}
