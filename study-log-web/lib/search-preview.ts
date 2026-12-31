interface ResultLine {
  date: string;
  matches: string[];
}

// The dropdown needs one short excerpt. Keep the original search response for
// clients that show multiple matches or use the full set of headings.
export function searchPreviews(results: ResultLine[], query: string, ignoreCase: boolean): ResultLine[] {
  const needle = ignoreCase ? query.trim().toLowerCase() : query.trim();
  return results.map(({ date, matches }) => ({ date, matches: [searchExcerpt(matches[0] || "", needle, ignoreCase)] }));
}

export function searchExcerpt(line: string, needle: string, ignoreCase: boolean, leading = 8, trailing = 56): string {
  const index = Math.max(0, (ignoreCase ? line.toLowerCase() : line).indexOf(needle));
  const before = Array.from(line.slice(Math.max(0, index - leading * 2), index)).slice(-leading).join("");
  const after = Array.from(line.slice(index + needle.length, index + needle.length + trailing * 2)).slice(0, trailing).join("");
  const match = line.slice(index, index + needle.length);
  const prefix = before.length < index ? "…" : "";
  const suffix = index + match.length + after.length < line.length ? "…" : "";
  return prefix + before + match + after + suffix;
}
