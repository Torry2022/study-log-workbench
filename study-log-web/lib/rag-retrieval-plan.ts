import { isValidLogDate, todayInShanghai } from "./study-date.ts";
import type { RagRetrievalStrategy } from "./rag-types.ts";

export interface RagRetrievalPlan {
  invalidDate?: boolean;
  ranges?: Array<{ dateFrom: string; dateTo: string }>;
  eventDates?: boolean;
  dateFrom?: string;
  dateTo?: string;
  strategy: RagRetrievalStrategy;
  matchMode?: "literal";
  literalQuery?: string;
  maxChunks?: number;
  maxChars?: number;
}

const RETRIEVAL_STRATEGIES = new Set<RagRetrievalPlan["strategy"]>([
  "relevance",
  "timeline_summary",
  "comparison"
]);

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function utcDate(year: number, month: number, day: number): Date {
  return new Date(Date.UTC(year, month - 1, day));
}

function shiftDays(date: Date, days: number): Date {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
}

// Expand relative periods before parsing the list. This keeps "and" separate from
// "through" and lets literal searches use the same calendar as summaries.
function expandRelativePeriods(text: string, today: Date) {
  const year = today.getUTCFullYear(), month = today.getUTCMonth();
  let invalidDate = false;
  const throughToday = (start: Date) => {
    if (!Number.isFinite(start.getTime()) || start.getUTCFullYear() < 2000 || start > today) { invalidDate = true; return ""; }
    return toIsoDate(start) + "至" + toIsoDate(today);
  };
  const value = text.replace(/上一(?=个?(?:周|星期|月))/g, "上")
    .replace(/(最近|近|过去)\s*半年/g, "$1六个月")
    .replace(/(?:最近|近|过去)\s*([0-9零一二两三四五六七八九十百]+)\s*(?:个\s*)?(天|日|周|星期|月|年)(?!份|[0-9一二三四五六七八九十]+日)/g,
    (_, number, unit) => {
      const count = parseDayCount(number);
      if (!count) { invalidDate = true; return ""; }
      if (unit === "月" || unit === "年") {
        // Start just after the same day N months ago, clamped to the shorter month.
        const target = month - count * (unit === "年" ? 12 : 1);
        const last = new Date(Date.UTC(year, target + 1, 0)).getUTCDate();
        return throughToday(new Date(Date.UTC(year, target, Math.min(today.getUTCDate(), last) + 1)));
      }
      return throughToday(shiftDays(today, 1 - count * (unit === "天" || unit === "日" ? 1 : 7)));
    })
    .replace(/((?:上上|上|本|这)个?)(周|星期)([一二三四五六日天]\s*(?:至|到|和|与|、|~|—|-)\s*)(?=(?:周|星期)[一二三四五六日天])/g, "$1$2$3$1")
    .replace(/(上上|上|本|这)个?(?:周(?!期|围|转)|星期)([一二三四五六天末]|日(?!志|记|常|报|程))?/g, (_, period, weekDay) => {
      const week = period === "上上" ? -2 : period === "上" ? -1 : 0;
      const monday = shiftDays(today, week * 7 - (today.getUTCDay() + 6) % 7);
      if (weekDay === "末") return toIsoDate(shiftDays(monday, 5)) + "至" + toIsoDate(shiftDays(monday, 6));
      if (weekDay) return toIsoDate(shiftDays(monday, "一二三四五六日".indexOf(weekDay === "天" ? "日" : weekDay)));
      return toIsoDate(monday) + "至" + toIsoDate(week ? shiftDays(monday, 6) : today);
    })
    .replace(/(上上|上|本|这)个?月/g, (_, label) => {
      const start = new Date(Date.UTC(year, month - (label === "上上" ? 2 : Number(label === "上")), 1));
      return start.getUTCFullYear() + "年" + (start.getUTCMonth() + 1) + "月";
    })
    .replace(/(月|日|\d)(?:到|至)今天/g, "$1至今")
    .replace(/(今天|昨天|前天)/g, (_, label) => toIsoDate(shiftDays(today, label === "今天" ? 0 : label === "昨天" ? -1 : -2)));
  return { value, invalidDate };
}

function parseDayCount(value: string): number | null {
  if (/^\d+$/.test(value)) {
    const number = Number(value);
    return Number.isSafeInteger(number) ? number : null;
  }
  const digits: Record<string, number> = { 零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  const units: Record<string, number> = { 十: 10, 百: 100 };
  let total = 0;
  let digit = 0;
  for (const character of value) {
    if (character in digits) {
      digit = digits[character];
    } else if (character in units) {
      total += (digit || 1) * units[character];
      digit = 0;
    } else {
      return null;
    }
  }
  return total + digit || null;
}

function monthRange(year: number, month: number): Pick<RagRetrievalPlan, "dateFrom" | "dateTo"> {
  return {
    dateFrom: toIsoDate(utcDate(year, month, 1)),
    dateTo: toIsoDate(new Date(Date.UTC(year, month, 0)))
  };
}

function chinaToday(now: Date): Date {
  return new Date(`${todayInShanghai(now)}T00:00:00Z`);
}

export function chinaTodayIso(now = new Date()): string {
  return toIsoDate(chinaToday(now));
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && isValidLogDate(value);
}

function explicitDate(year: number, month: number, day: number): string | null {
  const value = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return isValidLogDate(value) ? value : null;
}

function withStrategyLimits(
  strategy: RagRetrievalPlan["strategy"],
  range: Pick<RagRetrievalPlan, "dateFrom" | "dateTo"> = {}
): RagRetrievalPlan {
  if (strategy === "timeline_summary") return { ...range, strategy, maxChunks: 20, maxChars: 30000 };
  if (strategy === "comparison") return { ...range, strategy, maxChunks: 12, maxChars: 18000 };
  return { ...range, strategy };
}

export function normalizeSemanticRetrievalPlan(value: unknown): RagRetrievalPlan | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Record<string, unknown>;
  const strategy = candidate.strategy;
  if (typeof strategy !== "string" || !RETRIEVAL_STRATEGIES.has(strategy as RagRetrievalPlan["strategy"])) {
    return null;
  }

  const hasDateFrom = candidate.dateFrom !== null && candidate.dateFrom !== undefined;
  const hasDateTo = candidate.dateTo !== null && candidate.dateTo !== undefined;
  if (hasDateFrom !== hasDateTo) return null;

  const range: Pick<RagRetrievalPlan, "dateFrom" | "dateTo"> = {};
  if (hasDateFrom && hasDateTo) {
    if (!isIsoDate(candidate.dateFrom) || !isIsoDate(candidate.dateTo)) return null;
    range.dateFrom = candidate.dateFrom;
    range.dateTo = candidate.dateTo;
    if (range.dateFrom > range.dateTo) {
      [range.dateFrom, range.dateTo] = [range.dateTo, range.dateFrom];
    }
  }

  return withStrategyLimits(strategy as RagRetrievalPlan["strategy"], range);
}

export function needsSemanticRetrievalPlanning(plan: RagRetrievalPlan): boolean {
  return !plan.invalidDate && !plan.eventDates && !plan.matchMode && !plan.dateFrom && !plan.dateTo && plan.strategy === "relevance";
}

function extractLiteralLookup(value: string): string | null {
  // Exact matching needs a source-location question or an explicit lookup action.
  // A verb occurring as a topic noun (e.g. a tool's positioning) is not an action.
  const sourceLookup = /(?:原文|哪天|什么时候|哪篇日志|哪个(?:日块|日志)|在哪(?:天|篇|个日块|个日志)?|哪里).{0,16}(?:写过|写了|提到过|提过|提到|记录过|记录了|记过|出现过|出现于|包含)/.test(value);
  const action = value.match(/(?:^|[，,；;。]\s*)(?:(?:(?:请|帮我|麻烦|只|先|再)\s*)+(?:搜索|查找|定位)(?:一下)?\s*|(?:搜索|查找|定位)(?:一下)?(?:\s+|(?=原文|日志|记录|[`“‘"'])))(?:原文|(?:日志|记录)(?:中|里)?的?)?\s*(.+?)[？?。！!]*$/);
  const hasLookupIntent = sourceLookup || !!action || /(?:查找|定位|搜索)(?:一下)?\s*(?:原文|日志|记录)?\s*(?=[`“‘"'])/.test(value);
  if (!hasLookupIntent) return null;

  const quoted = value.match(/`([^`\n]{1,120})`|“([^”\n]{1,120})”|‘([^’\n]{1,120})’|"([^"\n]{1,120})"|'([^'\n]{1,120})'/);
  const quotedValue = quoted?.slice(1).find(Boolean)?.trim();
  if (quotedValue) return quotedValue;

  const trailing = sourceLookup ? value.match(/(?:写过|写了|提到过|提过|提到|记录过|记录了|记过|出现过|出现于|包含)(?:一下|原文|日志)?\s*(?:关于)?\s*(.+?)[？?。！!]*$/) : action;
  const candidate = trailing?.[1]?.trim();
  if (!candidate || candidate.length > 120) return null;
  return candidate;
}

function explicitDateRange(value: string): Pick<RagRetrievalPlan, "dateFrom" | "dateTo"> | null {
  const namedDays = [...value.matchAll(/(20\d{2})[-年/](\d+)[-月/](\d+)日?/g)];
  for (let start = 0; start < namedDays.length - 2; start++) {
    const connected = [namedDays[start]];
    for (let next = start + 1; next < namedDays.length; next++) {
      const previous = connected[connected.length - 1];
      const separator = value.slice((previous.index ?? 0) + previous[0].length, namedDays[next].index ?? 0);
      if (!/^[ \t]*(?:至|到|与|和|及|、|~|—|-)[ \t]*$/.test(separator)) break;
      connected.push(namedDays[next]);
    }
    if (connected.length >= 3) {
      const dates = connected.map(day => explicitDate(Number(day[1]), Number(day[2]), Number(day[3])));
      if (dates.some(date => !date)) return {};
      const ordered = (dates as string[]).sort();
      return { dateFrom: ordered[0], dateTo: ordered[ordered.length - 1] };
    }
  }
  const match = value.match(
    /(20\d{2})[-年/](\d{1,2})[-月/](\d{1,2})日?[ \t]*(?:至|到|与|和|及|、|~|—|-)[ \t]*(?:(20\d{2})[-年/])?(?:(\d{1,2})[-月/])?(\d{1,2})日?/
  );
  if (!match) return null;
  const startYear = Number(match[1]);
  const startMonth = Number(match[2]);
  const dateFrom = explicitDate(startYear, startMonth, Number(match[3]));
  const dateTo = explicitDate(match[4] === undefined ? startYear : Number(match[4]), match[5] === undefined ? startMonth : Number(match[5]), Number(match[6]));
  // A recognized but invalid range must not fall back to its first day or month.
  return dateFrom && dateTo ? { dateFrom, dateTo } : {};
}

export function planRagRetrieval(query: string, now = new Date()): RagRetrievalPlan {
  // Event dates describe the subject, not when the user wrote a log.
  // Only discard an explicit rejected operation followed by a replacement request.
  // Negation inside a topic (e.g. “为什么不能重试”) is still searchable content.
  const activeText = query.replace(/^(?:不用|不要|无需)比较[^，,；;。]+[，,；;。]\s*(?=只(?:总结|回顾|查找|搜索))/, "");
  const literalQuery = extractLiteralLookup(activeText);
  // Quoted lookup text is content, not an independent calendar constraint.
  const active = (literalQuery ? activeText.replace(/`[^`\n]+`|“[^”\n]+”|‘[^’\n]+’|"[^"\n]+"|'[^'\n]+'/g, "") : activeText).normalize("NFKC")
    .replace(/([0-9零一二三四五六七八九十])[ \t]+(?=[年月日])/g, "$1")
    .replace(/([年月])[ \t]+(?=[0-9零一二三四五六七八九十]+[月日])/g, "$1");
  const withoutEventRanges = active.replace(/(?:(?:(?:20\d{2}年|前年|去年|今年|本年度|明年|后年)[ \t]*(?:的[ \t]*)?)?[零一二三四五六七八九十\d]+月[零一二三四五六七八九十\d]+日|20\d{2}[-/]\d+[-/]\d+)\s*(?:至|到|~|—|-)\s*(?:20\d{2}[-年/]|(?:前年|去年|今年|本年度|明年|后年)[ \t]*(?:的[ \t]*)?)?(?:[零一二三四五六七八九十\d]+[-月/])?[零一二三四五六七八九十\d]+日?(?=\s*(?:正式|首次)?(?:发布|推出|发生|上线|举办|版本))/g, "");
  const withoutEvents = withoutEventRanges.replace(/(?:(?:上上|上一?|本|这)个?(?:周|星期|月)[一二三四五六日天末]?|今天|昨天|前天|(?:最近|近|过去)\s*[0-9零一二两三四五六七八九十百半]+\s*(?:个\s*)?(?:天|日|周|星期|月|年))(?=\s*(?:正式|首次)?(?:发布|推出|发生|上线|举办|版本))/g, "")
    .replace(/(?:20\d{2}[-/]\d{1,2}(?:[-/]\d{1,2})?|(?:(?:20\d{2}年|前年|去年|今年|本年度|明年|后年)[ \t]*(?:的[ \t]*)?)?(?:[一二三四五六七八九十]+|\d{1,2})月(?:(?:[一二三四五六七八九十]+|\d{1,2})日)?|(?:20\d{2}年|前年|去年|今年|本年度|明年|后年)[ \t]*(?:的[ \t]*)?)(?=\s*(?:正式|首次)?(?:发布|推出|发生|上线|举办|版本))/g, "");
  const today = chinaToday(now);
  const relativeYears: Record<string, number> = { 前年: -2, 去年: -1, 今年: 0, 本年度: 0, 明年: 1, 后年: 2 };
  // Expand calendar qualifiers only after removing event dates.
  const relative = expandRelativePeriods(withoutEvents, today);
  const calendar = relative.value.replace(/(前年|去年|今年|本年度|明年|后年|20\d{2}年)[ \t]*(?:的[ \t]*)?/g,
    (full, label: string, offset, original) => {
      const y = label in relativeYears ? today.getUTCFullYear() + relativeYears[label] : Number(label.slice(0, 4));
      const rest = original.slice(offset + full.length);
      return /^(?:[零一二三四五六七八九十\d]+月|起?(?:以来|至今|到现在|至现在|到目前))/.test(rest)
        ? `${y}年` : `${y}年1月至${y}年12月`;
    });
  // Resolve calendar months in code, including an omitted year in “九月和十月”.
  const replacedYears = [...new Set([...query.slice(0, query.length - activeText.length).matchAll(/(20\d{2})年/g)].map(match => match[1]))];
  let year = Number((replacedYears.length === 1 ? replacedYears[0] : undefined) || today.getUTCFullYear());
  // Resolve omitted years across an ISO date list before deriving any scopes.
  const expandedIsoDates = calendar.replace(/((20\d{2})[-/]\d{1,2}[-/]\d{1,2})((?:\s*(?:至|到|与|和|及|、|,|，|~|—|-)\s*(?:(?:20\d{2})[-/])?\d{1,2}[-/]\d{1,2}(?!\d))+)/g,
    (_full, first, namedYear, rest: string) => {
      if (!/[与和及、,，]/.test(rest)) return _full;
      let listYear = namedYear;
      return first + rest.replace(/(?:(20\d{2})[-/])?(\d{1,2})[-/](\d{1,2})(?!\d)/g, (_date, nextYear, month, day) => {
        if (nextYear) listYear = nextYear;
        return `${listYear}-${month}-${day}`;
      });
    });
  // A month/day without a year uses the same calendar-year policy as a named month.
  // Resolve it before abbreviated day lists so their first endpoint has a year.
  let dayYear = year;
  let dayMonth: number | undefined;
  let abbreviatedEventDates = false;
  const expandedCalendarDays = expandedIsoDates.replace(/(?:(20\d{2})年)?([零一二三四五六七八九十]+|\d+)月([零一二三四五六七八九十]+|\d+)日|(20\d{2})[-/](\d+)[-/]\d+|(?:(20\d{2})年)?([零一二三四五六七八九十]+|\d+)月|(20\d{2})(?=年|[-/]\d)|([、和与及，,；;至到~—-][ \t]*)([零一二三四五六七八九十]+|\d+)日|([。！？!?\r\n])/g,
    (full, namedYear, monthText, dayText, isoYear, isoMonth, monthYear, monthOnly, dateYear, connector, abbreviatedDay, boundary, offset, original) => {
      if (boundary) { dayMonth = undefined; return full; }
      if (connector) {
        if (/^\s*(?:正式|首次)?(?:发布|推出|发生|上线|举办|版本)/.test(original.slice(offset + full.length))) {
          abbreviatedEventDates = true; return connector;
        }
        if (dayMonth === undefined) return full;
        return `${connector}${dayYear}年${dayMonth}月${parseDayCount(abbreviatedDay) ?? 0}日`;
      }
      if (isoYear) { dayYear = Number(isoYear); dayMonth = Number(isoMonth); return full; }
      if (monthOnly) { if (monthYear) dayYear = Number(monthYear); dayMonth = undefined; return full; }
      if (dateYear) { dayYear = Number(dateYear); return full; }
      if (namedYear) dayYear = Number(namedYear);
      dayMonth = parseDayCount(monthText) ?? 0;
      return `${dayYear}年${dayMonth}月${parseDayCount(dayText) ?? 0}日`;
    });
  // Enumerations inherit the named month: “10月1日、2日和3日”.
  // Require 日 on abbreviated items so ordinary numbers are not treated as dates.
  const expandDayLists = (text: string) => text.replace(/((20\d{2})年(\d{1,2})月\d{1,2}日)((?:\s*(?:、|和|与|及|至|到|~|—|-)\s*[零一二三四五六七八九十\d]+日)+)/g,
    (_full, first, namedYear, month, rest: string) => first + rest.replace(/([零一二三四五六七八九十\d]+)日/g, (_day, dayText) => `${namedYear}年${month}月${parseDayCount(dayText) ?? 0}日`));
  const previousDayShape = expandDayLists(expandedIsoDates);
  const expandedDays = expandedCalendarDays;
  // Track every explicit year in text order, including full dates skipped by the month matcher.
  const dated = expandedDays.replace(/(?:(20\d{2})年)?([一二三四五六七八九十]+|\d{1,2})月(?!\d|[一二三四五六七八九十]+日)|(20\d{2})(?=年|[-/]\d)/g, (full, namedYear, monthText, dateYear) => {
    if (dateYear) { year = Number(dateYear); return full; }
    const month = parseDayCount(monthText);
    if (!month || month > 12) return full;
    if (namedYear) year = Number(namedYear);
    return `${year}年${month}月`;
  });
  let invalidDate = relative.invalidDate;
  const value = dated.replace(/(20\d{2})(?:年(?:(\d+)月(?:(\d+)日)?)?|[-/](\d+)(?:[-/](\d+))?)\s*起?\s*(?:以来|至今|到现在|至现在|到目前(?:为止)?)/g,
    (_, year, month, day, isoMonth, isoDay) => {
      const start = explicitDate(Number(year), Number(month || isoMonth || 1), Number(day || isoDay || 1));
      if (!start || start > toIsoDate(today)) { invalidDate = true; return ""; }
      return start + "至" + toIsoDate(today);
    });
  let range: Pick<RagRetrievalPlan, "dateFrom" | "dateTo"> = {};

  const explicitRange = explicitDateRange(value);
  const explicitDay = value.match(/(20\d{2})[-年/](\d+)[-月/](\d+)日?/);
  const explicitMonth = value.match(/(20\d{2})[-年/](\d+)月?/);

  if (explicitRange) {
    range = explicitRange;
    if (!range.dateFrom) invalidDate = true;
  } else if (explicitDay) {
    const date = explicitDate(Number(explicitDay[1]), Number(explicitDay[2]), Number(explicitDay[3]));
    if (date) range = { dateFrom: date, dateTo: date };
    else invalidDate = true;
  } else if (explicitMonth) {
    const month = Number(explicitMonth[2]);
    if (month >= 1 && month <= 12) range = monthRange(Number(explicitMonth[1]), month);
    else invalidDate = true;
  } else if (/最近(?!邻|似)/.test(value)) {
    range = { dateFrom: toIsoDate(shiftDays(today, -6)), dateTo: toIsoDate(today) };
  }

  if (range.dateFrom && range.dateTo && range.dateFrom > range.dateTo) {
    [range.dateFrom, range.dateTo] = [range.dateTo, range.dateFrom];
  }
  const comparison = /(?:对比|比较|区分|区别|异同|差异|\bvs\.?\b)/i.test(value);
  const timelineSummary =
    Boolean(range.dateFrom || range.dateTo) && /(?:学了什么|学了哪些|学习内容|主要学习|总结|回顾|概览|大致学|分别.{0,8}(?:什么|哪些))/.test(value);
  const strategy = literalQuery ? "relevance" : comparison ? "comparison" : timelineSummary ? "timeline_summary" : "relevance";
  const plan = withStrategyLimits(strategy, range);
  if (invalidDate) plan.invalidDate = true;
  if (literalQuery) Object.assign(plan, { matchMode: "literal", literalQuery });
  if (withoutEvents !== active || abbreviatedEventDates) plan.eventDates = true;
  // Separate explicit scopes must not silently include days between them.
  // Resolve omitted years and endpoints before grouping, not only in the first range.
  let scopeYear = Number((replacedYears.length === 1 ? replacedYears[0] : undefined) || today.getUTCFullYear());
  // ISO endpoints may omit the day unit; Chinese abbreviated endpoints may not.
  const isoScopes = value.replace(/((20\d{2})[-/](\d+)[-/]\d+)(\s*(?:至|到|~|—|-)\s*)(?:(20\d{2})[-/])?(?:(\d+)[-/])?(\d+)(?!\d)/g,
    (_full, first, namedYear, month, connector, endYear, endMonth, day) =>
      `${first}${connector}${endYear || namedYear}-${endMonth || month}-${day}`);
  const namedScopes = isoScopes.replace(/(?:(20\d{2})年)?(\d+)月(?:(\d+)日?)?|(20\d{2})[-/](\d+)(?:[-/](\d+))?/g,
    (_full, namedYear, month, day, isoYear, isoMonth, isoDay) => {
      if (namedYear || isoYear) scopeYear = Number(namedYear || isoYear);
      return `${scopeYear}年${month || isoMonth}月${day || isoDay ? `${day || isoDay}日` : ""}`;
    });
  const scopeValue = namedScopes.replace(/((20\d{2})年(\d+)月\d+日)([ \t]*(?:至|到|与|和|及|、|~|—|-)[ \t]*)(?:(20\d{2})年)?(?:(\d+)月)?(\d+)日/g,
    (_full, first, namedYear, month, connector, endYear, endMonth, day) =>
      `${first}${connector}${endYear || namedYear}年${endMonth || month}月${day}日`);
  const scopePattern = /(20\d{2})[-年/](\d+)(?:[-月/](\d+)日?|月)?(?!\d)/g;
  const scopes = [...scopeValue.matchAll(scopePattern)];
  const groupedRanges = (matches: RegExpMatchArray[], ranges: Array<{ dateFrom: string; dateTo: string }>) => {
    const groups: typeof ranges = [];
    ranges.forEach((range, index) => {
      const previous = matches[index - 1];
      const connector = previous ? scopeValue.slice(previous.index! + previous[0].length, matches[index].index) : "";
      if (previous && /^\s*(?:至|到|~|—|-)\s*$/.test(connector)) {
        const group = groups[groups.length - 1];
        group.dateFrom = [group.dateFrom, range.dateFrom].sort()[0];
        group.dateTo = [group.dateTo, range.dateTo].sort().at(-1)!;
      } else groups.push({ ...range });
    });
    return groups.filter((range, index) => groups.findIndex(other => other.dateFrom === range.dateFrom && other.dateTo === range.dateTo) === index);
  };
  if (scopes.length > 1) {
    const ranges = scopes.map(scope => {
      const year = Number(scope[1]), month = Number(scope[2]);
      if (scope[3] !== undefined) {
        const date = explicitDate(year, month, Number(scope[3]));
        return date ? { dateFrom: date, dateTo: date } : null;
      }
      return month >= 1 && month <= 12 ? monthRange(year, month) : null;
    });
    if (ranges.every(Boolean)) {
      const grouped = groupedRanges(scopes, ranges as Array<{ dateFrom: string; dateTo: string }>).sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));
      // Preserve the existing single-range shape when only an endpoint was expanded.
      const generated = calendar !== withoutEvents || value !== dated;
      if (grouped.length > 1 || (!generated && (scopes.every(scope => scope[3] === undefined) || [...previousDayShape.matchAll(scopePattern)].length > 1))) {
        plan.ranges = grouped;
      } else Object.assign(plan, grouped[0]);
    }
    else plan.invalidDate = true;
  }
  if (plan.ranges?.length) {
    plan.dateFrom = plan.ranges.map(item => item.dateFrom).sort()[0];
    plan.dateTo = plan.ranges.map(item => item.dateTo).sort().at(-1);
    if (!literalQuery && plan.strategy === "relevance" && plan.ranges.length > 1 && /变化|改变|不同/.test(value)) {
      Object.assign(plan, withStrategyLimits("comparison", { dateFrom: plan.dateFrom, dateTo: plan.dateTo }));
    }
  }
  return plan;
}
