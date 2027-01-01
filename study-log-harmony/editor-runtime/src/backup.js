import { compareRevision, takeChanges } from '../../../study-log-web/lib/revision-diff.ts';

function element(tag, text = '', className = '') {
  const node = document.createElement(tag);
  node.textContent = text;
  node.className = className;
  return node;
}

function action(label, click, className = '') {
  const node = element('button', label, className);
  node.type = 'button';
  node.onclick = click;
  return node;
}

// Both workflows compose into an editable copy. Never send a write from this view.
function renderRevision(current, incoming, time, options) {
  const { revision, conflict, base, draft } = options;
  const parts = compareRevision(current, incoming, base);
  const selected = new Set();
  const main = document.querySelector('main');
  const header = document.querySelector('header');
  main.hidden = false;
  const first = conflict ? '当前已保存' : draft ? '当前编辑稿' : '当前已保存';
  const second = conflict ? '本机草稿' : '历史内容';
  const left = element('div', first), right = element('div', second);
  if (time) right.append(element('small', '留档时间 ' + time));
  header.replaceChildren(left, right);
  document.documentElement.classList.add('revision');
  const bar = element('nav');
  const full = action('全文', () => { expanded = !expanded; draw(); });
  const summary = element('span');
  const preview = action('预览结果', () => showPreview(), 'primary');
  const changes = action('只看变化', () => { expanded = false; draw(); });
  const original = action('编辑前', () => {
    if (originalOpen) { draw(); return; }
    originalOpen = true;
    original.textContent = '返回对照';
    changes.hidden = full.hidden = preview.hidden = true;
    summary.textContent = '编辑前原文';
    header.hidden = true;
    main.replaceChildren(element('pre', base || '编辑前没有正文。'));
    window.scrollTo(0, 0);
  });
  original.hidden = base === undefined;
  bar.append(changes, full, original, summary, preview);
  const pane = element('section');
  const result = element('textarea');
  result.setAttribute('aria-label', '预览结果');
  result.value = current;
  result.spellcheck = false;
  const back = action('返回对照', () => {
    if (applying || composing) return;
    result.blur();
    pane.hidden = true;
    bar.hidden = main.hidden = header.hidden = false;
    announce();
    window.scrollTo(0, offset);
  });
  const apply = action('带回编辑', () => {
    if (composing || applying || result.value === current) return;
    if (conflict && !confirming && parts.some((part, index) =>
        part.changed && part.origin !== 'saved' && !selected.has(index))) {
      confirming = true;
      explanation.textContent = '有些本机修改尚未选用。带回将替换原草稿，已保存的日志不变。';
      apply.textContent = '确认替换草稿';
      return;
    }
    applying = true;
    result.readOnly = true;
    apply.disabled = back.disabled = true;
    window.backupFrames.apply(revision, result.value);
  }, 'primary');
  const actions = element('nav');
  const note = element('span', '带回后需手动保存');
  actions.append(back, note, apply);
  const explanation = element('p');
  pane.append(actions, explanation, result);
  pane.hidden = true;
  document.body.replaceChildren(bar, header, main, pane);
  let expanded = false, originalOpen = false, composing = false, applying = false, confirming = false;
  let offset = 0, computed = current, manual = false;
  const announce = () => window.backupFrames.modified(revision, manual || selected.size > 0, !pane.hidden);
  function update() {
    confirming = false;
    apply.textContent = '带回编辑';
    manual = result.value !== computed;
    apply.disabled = applying || composing || result.value === current;
    preview.textContent = manual ? '预览手改' : '预览结果';
    announce();
  }
  window.revisionIdle = () => {
    applying = false;
    result.readOnly = false;
    back.disabled = false;
    update();
  };
  result.oncompositionstart = () => { composing = true; update(); };
  result.oncompositionend = () => { composing = false; update(); };
  result.oninput = update;
  function showPreview() {
    if (!manual) {
      computed = takeChanges(parts, selected);
      result.value = computed;
    }
    explanation.textContent = '以' + first + '为底稿，已选 ' + selected.size + ' 处。可直接修改下方正文。' +
      (conflict ? '带回后将替换本机草稿，请核实未选内容。' : '');
    offset = window.scrollY;
    pane.hidden = false;
    bar.hidden = main.hidden = header.hidden = true;
    update();
    window.scrollTo(0, 0);
  }
  function draw() {
    originalOpen = false;
    original.textContent = '编辑前';
    changes.hidden = full.hidden = preview.hidden = header.hidden = false;
    changes.setAttribute('aria-pressed', String(!expanded));
    full.setAttribute('aria-pressed', String(expanded));
    const fragment = document.createDocumentFragment();
    const count = parts.filter(part => part.changed).length;
    summary.textContent = selected.size + ' / ' + count + ' 处';
    if (!count) fragment.append(element('p', '两份正文相同。'));
    for (const [index, part] of parts.entries()) {
      if (!expanded && !part.changed && !parts[index - 1]?.changed && !parts[index + 1]?.changed) continue;
      const block = element('article');
      if (part.changed) {
        const line = element('div', '', 'section-name');
        const title = element('strong', part.section || '正文');
        const attribution = { local: '本机修改', saved: '已保存版本有修改', both: '此节两边都有修改' }[part.origin];
        if (conflict && attribution) title.append(element('small', attribution));
        const verb = part.incoming ? (conflict ? '选用本机' : '选用历史') : '删除此段';
        const toggle = action(selected.has(index) ? '已选用' : verb, () => {
          if (manual) {
            const cancel = action('取消', () => line.replaceChildren(title, toggle));
            const replace = action('重新选择', () => {
              result.value = computed;
              manual = false;
              line.replaceChildren(title, toggle);
              toggle.click();
            });
            line.replaceChildren(element('span', '重选将放弃预览中的手改。'), cancel, replace);
            return;
          }
          if (selected.has(index)) selected.delete(index);
          else selected.add(index);
          toggle.setAttribute('aria-pressed', String(selected.has(index)));
          toggle.textContent = selected.has(index) ? '已选用' : verb;
          summary.textContent = selected.size + ' / ' + count + ' 处';
          update();
        });
        toggle.setAttribute('aria-pressed', String(selected.has(index)));
        line.append(title, toggle);
        block.append(line);
      }
      const row = element('div', '', 'row ' + (part.changed ? 'changed' : 'context'));
      // Leading separators belong to the document, not to the top of each comparison cell.
      const left = part.current.replace(/^\n+/, ''), right = part.incoming.replace(/^\n+/, '');
      const words = part.changed && left && right && left.length + right.length < 6000 ?
        diffWordsWithSpace(left, right, { maxEditLength: 300 }) : undefined;
      for (const [side, text] of [['current', left], ['historical', right]]) {
        const cell = element('div', '', 'cell ' + side);
        const code = element('code');
        const currentSide = side === 'current';
        if (part.changed && left === right) {
          const count = (currentSide ? part.current : part.incoming).length - text.length;
          code.append(element('small', '段前换行 ' + count + ' 次'), text);
        } else if (!text) {
          code.append(element('small', '仅见于' + (currentSide ? second : first)));
          code.append(element('span', currentSide ? right : left, 'other-side'));
        } else if (words) {
          for (const word of words) {
            if (side === 'current' ? word.added : word.removed) continue;
            code.append(element('mark', word.value, word.added || word.removed ? 'changed' : ''));
          }
        } else code.textContent = text;
        cell.append(code);
        row.append(cell);
      }
      block.append(row);
      fragment.append(block);
    }
    main.replaceChildren(fragment);
    window.scrollTo(0, 0);
  }
  draw();
}

import { diffLines, diffWordsWithSpace } from 'diff';

// Same paired-line and word-level comparison as the website's BackupDiffViewer.
export function buildRows(current, historical) {
  const rows = [];
  let left = 1, right = 1, removed = [], added = [];
  const flush = () => {
    for (let i = 0; i < Math.max(removed.length, added.length); i++) {
      const a = removed[i], b = added[i];
      rows.push({ kind:a === undefined ? 'added' : b === undefined ? 'removed' : 'changed',
        a:a === undefined ? null : { number:left++, text:a },
        b:b === undefined ? null : { number:right++, text:b } });
    }
    removed = []; added = [];
  };
  for (const change of diffLines(current, historical)) {
    const lines = change.value.replace(/\r\n?/g, '\n').split('\n');
    if (change.value.endsWith('\n')) lines.pop();
    if (change.removed) removed.push(...lines);
    else if (change.added) added.push(...lines);
    else {
      flush();
      for (const text of lines) rows.push({ kind:'unchanged', a:{ number:left++, text }, b:{ number:right++, text } });
    }
  }
  flush();
  return rows;
}

window.renderBackup = (current, historical, dark, historicalTime = '', options) => {
  document.documentElement.classList.toggle('dark', dark);
  if (options) return renderRevision(current, historical, historicalTime, options);
  const heading = document.querySelector('header>div:last-child');
  heading.textContent = '历史内容';
  const time = document.createElement('small');
  time.textContent = historicalTime;
  heading.append(time);
  const fragment = document.createDocumentFragment();
  for (const row of buildRows(current, historical)) {
    const node = document.createElement('div'); node.className = `row ${row.kind}`;
    const changes = row.a && row.b && row.kind === 'changed' ? diffWordsWithSpace(row.a.text, row.b.text) : null;
    for (const [side, value] of [['current', row.a], ['historical', row.b]]) {
      const cell = document.createElement('div'); cell.className = `cell ${side}`;
      const number = document.createElement('span'); number.className = 'number'; number.textContent = value?.number || '';
      const code = document.createElement('code');
      if (changes) {
        for (const part of changes) {
          if (side === 'current' ? part.added : part.removed) continue;
          const mark = document.createElement('mark'); mark.textContent = part.value;
          if (side === 'current' ? part.removed : part.added) mark.className = 'changed';
          code.append(mark);
        }
      } else code.textContent = value?.text || '\u00a0';
      cell.append(number, code); node.append(cell);
    }
    fragment.append(node);
  }
  document.querySelector('main').replaceChildren(fragment);
  window.scrollTo(0, 0);
};
