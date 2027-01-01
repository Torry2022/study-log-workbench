import { assertEditableDayBody, InvalidDayContentError, parseWithBoundary, toEditableDayBody } from "./day-content.ts";

interface DayBlock {
  date: string;
  start: number;
  end: number;
  content: string;
}

// normalized has exactly one system date line followed by a blank line.
// Do not trim the first line of an indented code example.
export function appendDayContent(date: string, current: string, normalized: string): string {
  const incoming = normalized.slice(normalized.indexOf("\n\n") + 2);
  const combined = incoming ? `${current}\n\n${incoming}` : current;
  assertEditableDayBody(toEditableDayBody(date, combined));
  return combined;
}

function boundaryAfter(prefix: string, newline: string): string {
  if (!prefix) return "";
  return prefix.endsWith(newline + newline) ? "" : prefix.endsWith(newline) ? newline : newline + newline;
}

// Work inside the caller's write lock. Re-read the candidate with the real file
// parser before creating a backup or changing the source, even on restore.
export function prepareDayWrite<T extends DayBlock>(
  source: string, days: T[], date: string, replacement: string | null, parse: (text: string) => T[]
) {
  const current = days.find(day => day.date === date);
  const tail = days.at(-1);
  // The last parsed block can already contain a hidden date in a damaged file.
  if (tail) parseWithBoundary(tail.content, true);

  const newline = source.includes("\r\n") ? "\r\n" : "\n";
  const expected = replacement?.replace(/\r?\n/g, newline).trimEnd();
  let next: string;
  if (expected === undefined) {
    if (!current) throw new InvalidDayContentError("没有找到要删除的日志");
    next = source.slice(0, current.start) + source.slice(current.end);
  } else {
    const at = current?.start ?? days.find(day => day.date > date)?.start ?? source.length;
    const prefix = source.slice(0, at);
    const suffix = source.slice(current?.end ?? at);
    let boundary = current ? "" : boundaryAfter(prefix, newline);
    if (!current && days.some(day => day.start < at) && !/(?:^|\r?\n)[ \t]*---[ \t]*$/.test(prefix.trimEnd())) {
      boundary += `---${newline}${newline}`;
    }
    next = prefix + boundary + expected + newline + newline + "---" + newline + (suffix ? newline : "") + suffix;
  }

  const result = parse(next);
  const updated = result.find(day => day.date === date);
  const before = days.filter(day => day.date !== date);
  const after = result.filter(day => day.date !== date);
  if (updated?.content !== expected || before.length !== after.length ||
      before.some((day, i) => day.date !== after[i].date || day.content !== after[i].content)) {
    throw new InvalidDayContentError("本次修改会影响日志的日期分界，未写入文件。请核对日期和正文。");
  }
  return { next, updated };
}
