// Find a match in the normalized form, but quote only characters from the source.
function locate(text, needle, literal) {
  const normalize = value => literal ? value.normalize("NFKC") : value.normalize("NFKC").toLowerCase();
  const term = normalize(needle);
  if (!term) return null;
  const offset = normalize(text).indexOf(term);
  if (offset < 0) return null;
  const end = offset + term.length;
  if (normalize(text.slice(offset, end)) === term) return { start: offset, end };

  // Compatibility characters before the match can expand into several characters.
  let start, position = 0;
  const segments = new Intl.Segmenter("zh-CN", { granularity: "grapheme" });
  for (const { index, segment } of segments.segment(text)) {
    position += normalize(segment).length;
    if (start === undefined && position > offset) start = index;
    if (position >= end) return { start, end: index + segment.length };
  }
  return null;
}

function around(text, limit, hit) {
  if (text.length <= limit) return text;
  const center = hit ? Math.floor((hit.start + hit.end) / 2) : 0;
  let start = Math.min(Math.max(0, center - Math.floor(limit / 2)), text.length - limit);
  let end = start + limit;
  if (/[\uDC00-\uDFFF]/.test(text[start])) start++;
  if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
  return text.slice(start, end).trim();
}

// Score overlapping passages by distinct query terms. Repeating the same word
// in an introduction should not outweigh a passage that explains their relation.
function jointHit(text, terms, allowance) {
  const tokens = [...new Set(terms.map(term => term.normalize("NFKC").toLowerCase()).filter(Boolean))];
  if (tokens.length < 2 || text.length <= Math.min(700, allowance)) return null;
  const width = Math.min(160, allowance);
  let best = 1, offset = -1;
  for (let start = 0; start < text.length; start += Math.max(1, Math.floor(width / 2))) {
    const span = text.slice(start, start + width).normalize("NFKC").toLowerCase();
    const count = tokens.filter(token => span.includes(token)).length;
    if (count > best) { best = count; offset = start; }
    if (best === tokens.length) break;
  }
  return offset < 0 ? null : { start: offset, end: Math.min(text.length, offset + width) };
}

export function evidenceWindow(text, allowance, query, terms = [], literal = false, heading = "") {
  let hit = locate(text, query, literal);
  if (!literal && !hit) hit = jointHit(text, terms, allowance);
  if (!literal && !hit) {
    for (const term of [...terms].sort((a, b) => b.length - a.length)) {
      hit = locate(text, term, false);
      if (hit) break;
    }
  }
  const titleHit = literal && !hit && locate(heading || "", query, true);
  if (literal && !titleHit && (!hit || hit.end - hit.start > allowance)) return null;
  const content = around(text, allowance, hit);
  if (!content) return null;
  const quote = titleHit ? heading : text;
  const target = titleHit || hit;
  const length = Math.min(4000, Math.max(700, target ? target.end - target.start : 0));
  const excerpt = titleHit || length < allowance ? around(quote, length, target) : content;
  return { content, excerpt, truncated: content.length < text.length };
}
