import { dayHeadingPrefix } from './LogDayBody';
import { LogSearchResult as SearchResult } from './LogModels';

export class SearchLocation {
  sectionIndex: number = -2;
  title: string = '';
  hitLine: number = 0;
  dateLine: string = '';
  sourceOnly: boolean = false;
  changed: boolean = false;
  excerpt: string = '';
}

function dayFingerprint(markdown: string): string {
  const text = markdown.trim();
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function searchLocation(content: string, match?: SearchResult, dirty: boolean = false): SearchLocation {
  const location = new SearchLocation();
  if (!match || !match.hitLine || match.sectionIndex === undefined) return location;
  const markdown = content.replace(/\r\n?/g, '\n');
  location.changed = dirty || (!!match.dayFingerprint && dayFingerprint(markdown) !== match.dayFingerprint);
  location.excerpt = match.matches[0] || '';
  // The reader receives only the editable body, without the date or leading blank lines.
  const prefix = dayHeadingPrefix(markdown, match.date);
  const offset = prefix ? Math.max(1, prefix.split('\n').length - 1) : 0;
  location.dateLine = prefix ? markdown.split('\n', 1)[0] : '';
  location.hitLine = offset > 0 && match.hitLine === 1 ? -1 : match.hitLine - offset;
  location.sectionIndex = match.sectionIndex;
  location.title = match.heading || '';
  location.sourceOnly = match.sourceOnly ?? false;
  return location;
}
