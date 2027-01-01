import { unified } from "unified";
import remarkParse from "remark-parse";
import { normalizeLogHeadingDate } from "./study-date.ts";

const markdownParser = unified().use(remarkParse);

export const INVALID_DAY_CONTENT_ERROR_CODE = "invalid_day_content";

export interface MarkdownRootHeading {
  text: string;
  level: number;
  line: number;
  start: number;
  end: number;
}

export class InvalidDayContentError extends Error {
  readonly code = INVALID_DAY_CONTENT_ERROR_CODE;

  readonly line?: number;

  constructor(message = "当前日志正文不能包含二级标题；日期标题由系统维护，请改用三级标题", line?: number) {
    super(message);
    this.line = line;
    this.name = "InvalidDayContentError";
  }
}

export function stripTrailingStructuralSeparator(markdown: string): string {
  const trimmed = markdown.trimEnd();
  const last = markdownParser.parse(trimmed).children.at(-1);
  const start = last?.position?.start.offset;
  if (last?.type === "thematicBreak" && start !== undefined && /^[ \t]*---[ \t]*$/.test(trimmed.slice(start))) {
    return trimmed.slice(0, start).trimEnd();
  }
  return trimmed;
}

export function atxHeadingText(line: string): string | undefined {
  return line.match(/^ {0,3}(#{2,6})(?!#)[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/)?.[2].trim();
}

export function findRootAtxHeadings(markdown: string, depth?: 2 | 3 | 4 | 5 | 6, separators?: Set<number>): MarkdownRootHeading[] {
  const headings: MarkdownRootHeading[] = [];
  // Root headings describe days/sections; code, lists and quotes do not.
  for (const node of markdownParser.parse(markdown).children) {
    if (separators && node.type === "thematicBreak" && node.position) {
      const start = node.position.start.offset;
      if (start !== undefined && markdown.slice(start, node.position.end.offset).trim() === "---") {
        separators.add(markdown.indexOf("---", start));
      }
    }
    if (node.type !== "heading" || node.depth < 2 || (depth && node.depth !== depth) || !node.position) continue;
    const offset = node.position.start.offset;
    const end = node.position.end.offset;
    if (offset === undefined || end === undefined) continue;
    const start = offset === 0 ? 0 : markdown.lastIndexOf("\n", offset - 1) + 1;
    const line = markdown.slice(start, end);
    const text = atxHeadingText(line);
    if (text === undefined) continue;
    headings.push({
      text,
      level: node.depth,
      line: node.position.start.line,
      start,
      end: start + line.length
    });
  }

  return headings;
}

export function findLevelTwoHeadings(markdown: string): MarkdownRootHeading[] {
  return findRootAtxHeadings(markdown, 2);
}

// Parse a following root heading with the same Markdown grammar as the file index.
// An unfinished fence or raw HTML block can otherwise hide even a later day's date.
export function parseWithBoundary(content: string, stored = false) {
  const prefix = content + "\n\n---\n\n";
  const nodes = markdownParser.parse(prefix + "## Next").children;
  const marker = nodes.pop();
  if (marker?.type !== "heading" || marker.depth !== 2 || marker.position?.start.offset !== prefix.length) {
    if (stored) throw new InvalidDayContentError("原文件中有未闭合的内容，无法确认日期分界。请先核对原文件和历史版本。");
    const line = marker?.position?.start.line;
    const subject = marker?.type === "code" ? "代码块" : "HTML 块";
    throw new InvalidDayContentError(
      `${line ? "正文第 " + line + " 行的" : ""}${subject}尚未闭合，可能影响后续日期。请补上结束标记后再保存。`, line);
  }
  return nodes;
}

export function assertEditableDayBody(content: string): void {
  // Parse both ATX and Setext syntax; nested examples are not day structure.
  for (const node of parseWithBoundary(content)) {
    if (node.type !== "heading") continue;
    if (node.depth === 1) {
      throw new InvalidDayContentError("日志正文不能使用一级标题，请改用三级至六级标题");
    }
    if (node.depth === 2) throw new InvalidDayContentError();
  }
}

export function toEditableDayBody(date: string, content: string): string {
  const trimmed = stripTrailingStructuralSeparator(content);
  const heading = findLevelTwoHeadings(trimmed)[0];
  if (!heading || heading.start !== 0 || normalizeLogHeadingDate(heading.text) !== date) return trimmed;
  return trimmed.slice(heading.end).replace(/^(?:\r?\n)+/, "").trimEnd();
}

export function normalizeDayContent(date: string, content: string): string {
  const original = stripTrailingStructuralSeparator(content);
  const trimmed = original.replace(/^(?:[ \t]*\r?\n)+/, "");
  if (!trimmed) return `## ${date}\n\n`;

  const headings = findLevelTwoHeadings(trimmed);
  let body = original;
  if (headings[0]?.start === 0) {
    const firstHeading = headings[0];
    if (normalizeLogHeadingDate(firstHeading.text) !== date) {
      throw new InvalidDayContentError("日志顶部日期与当前选择的日期不一致");
    }
    body = trimmed.slice(firstHeading.end).replace(/^(?:[ \t]*\r?\n){1,2}/, "");
  }

  // Keep leading blank lines until diagnostics have been mapped to the editor.
  assertEditableDayBody(body);
  body = body.replace(/^(?:[ \t]*\r?\n)+/, "");
  return body ? `## ${date}\n\n${body}` : `## ${date}\n\n`;
}
