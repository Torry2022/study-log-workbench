export interface EditorLinkCandidate {
  kind: 'day' | 'heading';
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

export interface EditorLinkVerification { valid: boolean; }

export interface EditorLinksResponse {
  results: EditorLinkCandidate[];
  hasMore?: boolean;
}

export interface EditorLinkSearchOptions {
  headingsOnly: boolean;
  caseSensitive: boolean;
  date: string;
  offset: number;
  limit?: number;
}

export function editorLinkSearchPath(query: string, options: EditorLinkSearchOptions): string {
  const parts: string[] = [
    `query=${encodeURIComponent(query)}`,
    `limit=${options.limit || 40}`,
    `offset=${Math.max(0, options.offset)}`,
    `ignoreCase=${options.caseSensitive ? 'false' : 'true'}`
  ];
  if (options.headingsOnly) parts.push('scope=heading');
  if (options.date) parts.push(`date=${encodeURIComponent(options.date)}`);
  parts.push('editor=1');
  return `/links?${parts.join('&')}`;
}

export function editorLinkVerificationPath(candidate: EditorLinkCandidate): string {
  if (!candidate.targetVersion) throw new Error('请先升级工作台服务，再插入内部链接。');
  return `/links?date=${encodeURIComponent(candidate.date)}&verify=${encodeURIComponent(candidate.targetVersion)}`;
}

export function editorLinkMarkup(candidate: EditorLinkCandidate, alias: string, wholeDay: boolean = false): string {
  const date = candidate.date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)) ||
    new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) throw new Error('内部链接日期无效');
  if (wholeDay) return editorLinkMarkup({ kind: 'day', date, heading: null, preview: '' }, alias);
  if (candidate.ambiguous) throw new Error('同一天有多个同名小节，请改为链接整篇日志。');
  if (candidate.unsupported) throw new Error('小节标题包含不支持的字符，请改为链接整篇日志。');
  if (candidate.heading && /[#|\r\n\]]/.test(candidate.heading)) throw new Error('目标标题包含内部链接不支持的字符');
  if (candidate.headingId && (!candidate.heading || !/^[\w\u3400-\u9fff-]+$/u.test(candidate.headingId))) {
    throw new Error('目标小节标识无效');
  }
  const target = candidate.heading ? `${date}#${candidate.headingId || candidate.heading}` : date;
  const label = alias.replace(/\s+/g, ' ').trim();
  if (/[|\]]/.test(label)) throw new Error('显示文字不能包含 | 或 ]');
  const display = label || candidate.heading || date;
  return `[[${target}${display !== (candidate.headingId || candidate.heading || date) ? `|${display}` : ''}]]`;
}
