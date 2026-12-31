// Search the saved lines, not just the first occurrence in the rendered day.
// Keep matches local to this reader. Stepping never creates a navigation target.
function createReaderSearch(reader, bar, locate) {
  const section = bar.querySelector('.search-section');
  const sourceLabel = bar.querySelector('.search-source-label');
  const position = bar.querySelector('.search-position');
  const steps = bar.querySelectorAll('[data-step]');
  const source = bar.querySelector('code');
  let state;
  let highlight;

  let citationMarks = [];
  function citation(markdown, evidence, oldTitle, scroll = true) {
    clear();
    const wiki = reader.classList.contains('wiki-document');
    const [excerpt, quote, original] = JSON.parse(evidence || '["",""]');
    const hit = verifyCitation(original ?? markdown, excerpt, quote, wiki);
    const notice = hit.notice;
    if (hit.needle) citationMarks = markCitation(reader, hit);
    const first = citationMarks[0];
    const heading = first && Array.from(reader.querySelectorAll(':scope > h3')).reverse().find(item =>
      item.contains(first) || (item.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING));
    const current = wiki ? reader.querySelector('.wiki-topic-heading h1')?.textContent : heading?.textContent;
    const renamed = first && oldTitle && headingWithoutNumber(current || '') !== headingWithoutNumber(oldTitle);
    const message = notice || (!first ? '已在源码中核对到摘录，阅读视图无法精确定位。' :
      renamed ? (wiki ? '主题标题已变化，已定位到原文。' : '所在小节已变化，已定位到原文。') : '');
    state = { evidence, oldTitle, first: reader.firstElementChild };
    bar.hidden = !message;
    bar.classList.add('citation');
    section.textContent = message;
    steps.forEach(button => { button.hidden = true; });
    sourceLabel.hidden = source.hidden = !!first || !excerpt;
    sourceLabel.textContent = '回答时的摘录';
    source.textContent = source.hidden ? '' : excerpt;
    bar.querySelector('[data-close]').setAttribute('aria-label', '关闭来源核对');
    if (scroll) locate(first || reader, heading);
    return !!first;
  }

  function clear() {
    citationMarks.forEach(removeSearchHighlight);
    citationMarks = [];
    bar.classList.remove('citation');
    sourceLabel.textContent = '仅源码';
    bar.querySelector('[data-close]').setAttribute('aria-label', '关闭搜索定位');
    if (highlight) removeSearchHighlight(highlight);
    highlight = state = null;
    bar.hidden = true;
    section.textContent = position.textContent = source.textContent = '';
  }

  // Marked emits one root element per normal block. A definition is invisible
  // and raw HTML may emit several elements. Never treat a nested H3 as a section.
  function collect(markdown, pattern, headingsOnly, target) {
    const hits = [];
    const template = document.createElement('template');
    let child = 0, line = 1, index = -1, heading = null;
    if (!headingsOnly && target.dateLine?.match(pattern)) {
      hits.push({ line: -1, raw: target.dateLine, index, heading });
    }
    for (const token of marked.lexer(markdown.replace(/\r\n?/g, '\n'))) {
      const lines = token.raw.split('\n');
      const start = line;
      line += lines.length - 1;
      if (token.type === 'space') continue;
      let block = null;
      if (token.type === 'html') {
        template.innerHTML = DOMPurify.sanitize(token.raw);
        child += template.content.childElementCount;
      } else if (token.type !== 'def') {
        block = reader.children[child++];
      }
      const rootHeading = token.type === 'heading' && token.depth === 3 && token.text.trim();
      if (rootHeading) {
        if (block?.tagName !== 'H3') return [];
        index++;
        heading = block;
      }
      if (headingsOnly && !rootHeading) continue;
      let ordinal = 0;
      for (let i = 0; i < lines.length; ++i) {
        const raw = lines[i];
        if (!raw.match(pattern)) continue;
        // Count only visible matches preceding this line in the same block.
        // A hidden link destination must not consume a later label's match.
        let text = raw;
        if (token.type === 'code') {
          if (!token.codeBlockStyle && (i === 0 || (i === lines.length - 1 && /^ {0,3}(?:~{3,}|\x60{3,})\s*$/.test(raw)))) text = '';
        } else if (block) {
          template.innerHTML = DOMPurify.sanitize(marked.parseInline(raw));
          text = template.content.textContent;
        }
        const count = text.match(pattern)?.length || 0;
        hits.push({ line: start + i, raw, text, index, heading, block, ordinal: count ? ordinal : -1 });
        ordinal += count;
      }
    }
    return hits;
  }

  function markAt(root, pattern, ordinal) {
    if (!root || ordinal < 0) return null;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.parentElement.closest('.katex, .mermaid-host, [hidden], script, style')) continue;
      for (const match of node.data.matchAll(pattern)) {
        if (ordinal-- !== 0) continue;
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const mark = document.createElement('mark');
        mark.className = 'search-hit-highlight';
        range.surroundContents(mark);
        return mark;
      }
    }
    return null;
  }

  function show(current, scroll = true) {
    if (highlight) removeSearchHighlight(highlight);
    state.current = current;
    const { hits, pattern, target } = state;
    const hit = hits[current];
    const onlySource = target.sourceOnly && current === state.initial;
    highlight = onlySource ? null : markAt(hit.block, pattern, hit.ordinal);
    const multiple = hits.length > 1;
    bar.hidden = !multiple && !!highlight;
    steps.forEach(button => { button.hidden = !multiple; });
    position.textContent = multiple ? (current + 1) + ' / ' + hits.length : '';
    section.textContent = hit.heading?.textContent || (hit.line === -1 ? '日期' : '正文');
    sourceLabel.hidden = !!highlight;
    source.hidden = !!highlight;
    source.textContent = '';
    if (!highlight) {
      source.textContent = hit.raw;
      const match = markAt(source, pattern, 0);
      if (match) source.scrollTop = match.offsetTop - source.clientHeight / 2;
    }
    if (scroll) locate(highlight || hit.block || hit.heading || reader, hit.heading);
    return true;
  }

  // Once edited, neither the old line number nor the old section index can
  // disambiguate a repeated title. Require a unique title and excerpt pair.
  function matchesExcerpt(hit, excerpt, lines) {
    if (!excerpt) return false;
    let text = excerpt.replace(/^…|…$/g, '');
    if (!text) return false;
    const matches = value => {
      const line = value?.trim();
      if (!line?.includes(text)) return false;
      return (excerpt.startsWith('…') || line.startsWith(text)) && (excerpt.endsWith('…') || line.endsWith(text));
    };
    if (matches(hit.raw) || matches(hit.text)) return true;
    if (!hit.heading || hit.block !== hit.heading) return false;
    // When the title itself matched, the result may show the first body line.
    for (let i = hit.line; i < lines.length; ++i) {
      const body = lines[i].trim();
      if (/^###\s/.test(body)) break;
      if (!body || /^(?:~{3,}|\x60{3,}|!\[|---$)/.test(body)) continue;
      return matches(body.replace(/^#{1,6}\s+/, ''));
    }
    return false;
  }

  function open(markdown, query, ignoreCase, headingsOnly, target, scroll = true) {
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), ignoreCase ? 'giu' : 'gu');
    const hits = collect(markdown, pattern, headingsOnly, target);
    const lines = target.changed && markdown.split(/\r?\n/);
    const matches = hits.filter(hit => {
      const title = headingWithoutNumber(hit.heading?.textContent).replace(/[*_~]/g, '');
      if (title !== headingWithoutNumber(target.title)) return false;
      return target.changed ? matchesExcerpt(hit, target.excerpt, lines) :
        hit.line === target.line && hit.index === target.section;
    });
    if (matches.length !== 1) return false;
    const initial = hits.indexOf(matches[0]);
    state = { hits, pattern, target, query, ignoreCase, headingsOnly, initial, first: reader.firstElementChild };
    return show(initial, scroll);
  }

  function snapshot() {
    if (!state) return null;
    if (state.evidence) return { evidence: state.evidence, oldTitle: state.oldTitle, sourceScroll: source.scrollTop };
    const { query, ignoreCase, headingsOnly, hits, current, target } = state;
    const hit = hits[current];
    return { query, ignoreCase, headingsOnly, target: {
      line: hit.line, section: hit.index, title: (hit.heading?.textContent || '').replace(/[*_~]/g, ''),
      dateLine: target.dateLine, sourceOnly: !highlight, excerpt: hit.raw.trim()
    }, sourceScroll: source.scrollTop };
  }

  function refresh(scroll) {
    if (!state || state.first === reader.firstElementChild) return;
    if (state.evidence) return citation(renderedOutlineContent, state.evidence, state.oldTitle, scroll);
    const { pattern, target, current, hits } = state;
    state.first = reader.firstElementChild;
    state.hits = collect(renderedOutlineContent, pattern, state.headingsOnly, target);
    if (state.hits[current]?.line !== hits[current].line) return clear();
    show(current, scroll);
  }

  steps.forEach(button => button.addEventListener('click', () => {
    const count = state.hits.length;
    show((state.current + Number(button.dataset.step) + count) % count);
  }));
  bar.querySelector('[data-close]').addEventListener('click', () => {
    window.clearLocatedHeading();
    clear();
  });
  function restore(markdown, saved, changed) {
    if (!saved) return true;
    if (saved.evidence) {
      citation(markdown, saved.evidence, saved.oldTitle, false);
      source.scrollTop = saved.sourceScroll;
      return true;
    }
    if (!open(markdown, saved.query, saved.ignoreCase, saved.headingsOnly, { ...saved.target, changed }, false)) return false;
    if (!source.hidden) source.scrollTop = saved.sourceScroll;
    return true;
  }
  return { open, citation, clear, refresh, snapshot, restore };
}
