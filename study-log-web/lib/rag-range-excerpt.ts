// Range reads return a generic prefix. Keep one contiguous piece of the original
// around related terms, without changing the full text, hash or read coverage.
export function rangeExcerpt(content: string, question: string): string {
  const limit = 700;
  if (content.length <= limit) return content;
  const words = new Set<string>();
  const segmenter = new Intl.Segmenter("zh-CN", { granularity: "word" });
  for (const { segment, isWordLike } of segmenter.segment(question.toLowerCase())) {
    if (isWordLike && segment.length > 1 && !/^\d+$/.test(segment)) words.add(segment);
    if (words.size === 64) break;
  }
  let best = 0, center = 0;
  for (let start = 0; words.size && start < content.length; start += 80) {
    const span = content.slice(start, start + 160).toLowerCase();
    let score = 0;
    for (const term of words) if (span.includes(term)) score++;
    if (score > best) { best = score; center = start + 80; }
    if (score === words.size) break;
  }
  let start = Math.min(Math.max(0, center - limit / 2), content.length - limit);
  let end = start + limit;
  if (/[\uDC00-\uDFFF]/.test(content[start])) start++;
  if (/[\uD800-\uDBFF]/.test(content[end - 1])) end--;
  return content.slice(start, end).trim();
}
