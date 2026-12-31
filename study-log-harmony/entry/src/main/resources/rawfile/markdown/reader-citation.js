// Match the visible form of historical Markdown excerpts. Preserve punctuation,
// identifier case and saved link destinations. Offsets refer to the original.
function citationText(body, references = false, plainLinks = false, plainLists = false) {
  const offsets = [];
  let text = '';
  function append(from, to) {
    for (let i = from; i < to; i++) {
      const space = /\s/.test(body[i]);
      if (space && text.endsWith(' ')) continue;
      text += space ? ' ' : body[i];
      offsets.push(i);
    }
  }
  let cursor = 0;
  const format = /(`|\*\*)([^\n]+?)\1|!?\[([^\]\n]+)\]\([^()\n]+\)|(^[ \t]*\*[ \t]+)|\[S\d+\]/gm;
  for (const match of body.matchAll(format)) {
    if ((match[3] && !plainLinks) || (match[4] && !plainLists)) continue;
    if (!match[1] && !match[3] && !match[4] && !references) continue;
    append(cursor, match.index);
    cursor = match.index + match[0].length;
    if (match[1]) {
      const trim = match[1] === '**' && /^`[^`]+`$/.test(match[2]) ? 3 : match[1].length;
      append(match.index + trim, cursor - trim);
    } else if (match[3]) {
      const start = match.index + (match[0].startsWith('!') ? 2 : 1);
      append(start, start + match[3].length);
    }
  }
  append(cursor, body.length);
  return { text, offsets };
}

function citationQuote(link) {
  const range = document.createRange();
  range.selectNodeContents(link.closest('p,li,td,blockquote,.qa-answer-body'));
  range.setEndBefore(link);
  return /(?:原文|原话)(?:写道|为|是)?[：: \t]*“([^”\r\n]+)”[ \t]*$/.exec(range.toString())?.[1]?.trim() || '';
}

function verifyCitation(body, excerpt, quote, wiki) {
  if (!excerpt.trim()) return { notice: '这条回答没有保存摘录，无法还原当时的依据。' };
  let context = excerpt.trim();
  const dateHeading = '## ' + window.readerDocumentKey + '\n';
  if (!wiki && context.startsWith(dateHeading)) context = context.slice(dateHeading.length).trim();
  if (wiki) {
    body = body.split(/(?:^|\n)##\s+(?:来源|相关页面)\s*(?:\n|$)/)[0]
      .replace(/<!--\s*wiki-ai-supplement:(?:start|end)\s*-->/g, '').replace(/\[\^(S\d+)]/g, '[$1]');
  }
  const { text, offsets } = citationText(body, wiki, !context.includes(']('), !context.includes('* '));
  const saved = citationText(context, wiki).text.trim();
  const needle = quote ? citationText(quote).text.trim() : saved;
  if (quote === null || !needle || !saved.includes(needle) || /(^|\n)\[…\](\n|$)/.test(context) || !text.includes(saved)) {
    return { notice: '当前原文与回答时的摘录未能完全对应，请对照原文核实。' };
  }
  const at = text.indexOf(needle);
  if (text.indexOf(needle, at + 1) !== -1) return { notice: '原文中有多处相同内容，无法确定回答引用的是哪一处。' };
  return { needle, text, raw: body.slice(offsets[at], offsets[at + needle.length - 1] + 1) };
}

// Lists, tables and excerpts clipped mid-line can include syntax absent from
// the rendered view. Only after verifying the entire excerpt, permit one of
// its original sentences if it is itself unique in both Markdown and the DOM.
function citationAnchor(hit, rendered) {
  function find(value) {
    if (!value) return;
    const pattern = new RegExp(value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'gu');
    const match = pattern.exec(rendered);
    if (!match) return;
    pattern.lastIndex = match.index + 1;
    if (!pattern.test(rendered)) return match;
  }
  const full = find(hit.needle);
  if (full) return full;
  for (const line of hit.raw.split('\n')) {
    if (/^\s*#{1,6}\s/.test(line)) continue;
    const plain = citationText(line, true, true, true).text.trim().replace(/^(?:[-+>]|\d+[.)])\s+/, '');
    for (const fragment of [plain, ...plain.split(/(?<=[。！？；])/u)]) {
      const part = fragment.trim();
      if (part.length < 5 || !hit.needle.includes(part) || hit.text.indexOf(part) !== hit.text.lastIndexOf(part)) continue;
      const found = find(part);
      if (found) return found;
    }
  }
}

// A range may span emphasis, inline code or multiple paragraphs. Only touch
// text nodes, preserving links and the original formatting. A source-only
// match (e.g. a URL) must not highlight unrelated visible text.
function markCitation(reader, hit) {
  const nodes = [];
  let text = '';
  const walker = document.createTreeWalker(reader, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.parentElement.closest('.katex,.mermaid-host,[hidden],script,style,.wiki-source-row,.wiki-topic-heading,.wiki-related-section,.wiki-topic-footer,.markdown-citation-link')) continue;
    nodes.push({ node, start: text.length });
    text += node.data;
  }
  const match = citationAnchor(hit, text);
  if (!match) return [];
  const marks = [];
  for (const { node, start } of nodes) {
    const from = Math.max(0, match.index - start);
    const to = Math.min(node.length, match.index + match[0].length - start);
    if (from >= to || !node.data.slice(from, to).trim()) continue;
    const range = document.createRange();
    range.setStart(node, from);
    range.setEnd(node, to);
    const mark = document.createElement('mark');
    mark.className = 'search-hit-highlight';
    range.surroundContents(mark);
    marks.push(mark);
  }
  return marks;
}
