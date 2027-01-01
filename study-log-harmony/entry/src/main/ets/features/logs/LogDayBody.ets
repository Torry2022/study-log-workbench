import { DayEntry } from './LogModels';

// Work on LF snapshots. Only the current day's opening ATX heading is outside the editor.
export function dayHeadingPrefix(markdown: string, date: string): string {
  const match = /^ {0,3}##[ \t]+(\d{4})-(\d{1,2})-(\d{1,2})(?:[ \t]+#+)?[ \t]*(?:\n|$)(?:[ \t]*\n)*/.exec(markdown);
  if (!match) return '';
  const headingDate = match[1] + '-' + match[2].padStart(2, '0') + '-' + match[3].padStart(2, '0');
  return headingDate === date ? match[0] : '';
}

export function editableDayBodyFromContent(content: string, date: string): string {
  const markdown = content.replace(/\r\n?/g, '\n');
  return markdown.slice(dayHeadingPrefix(markdown, date).length).trimEnd().replace(/\n {0,3}---$/, '').trimEnd();
}

export function editableDayBody(day: DayEntry): string { return editableDayBodyFromContent(day.content, day.date); }

export function matchesSubmittedDay(day: DayEntry, submittedText: string): boolean {
  return day.exists && !!day.version && editableDayBody(day) ===
    submittedText.replace(/\r\n?/g, '\n').replace(/^(?:[ \t]*\n)+/, '').trimEnd();
}

export function matchesDeletedDay(day: DayEntry, date: string): boolean {
  return day.date === date && !day.exists;
}

export function matchesRestoredContent(day: DayEntry, date: string, historicalContent: string): boolean {
  return day.date === date && day.exists && !!day.version &&
    editableDayBody(day) === editableDayBodyFromContent(historicalContent, date);
}
