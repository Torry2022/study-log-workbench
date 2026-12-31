import type { Element, Root, Text } from "hast";

// Inline extensions split a single Markdown text node into new siblings.
// Keep each fragment on its own source line, including after soft breaks.
export function sliceMarkdownText(node: Text, from: number, to = node.value.length, value = node.value.slice(from, to)): Text {
  const text: Text = { type: "text", value };
  const start = node.position?.start;
  if (!start) return text;
  const point = (index: number) => {
    const before = node.value.slice(0, index);
    const lineBreaks = before.split("\n").length - 1;
    return {
      line: start.line + lineBreaks,
      column: lineBreaks ? index - before.lastIndexOf("\n") : start.column + index,
      offset: start.offset === undefined ? undefined : start.offset + index
    };
  };
  text.position = { start: point(from), end: point(to) };
  return text;
}

export interface TextHighlight {
  query: string;
  ignoreCase: boolean;
  line: number;
}

// Use the parser's positions, never the first visible occurrence in the day.
export function createTextHighlightPlugin(target: TextHighlight | undefined, markdown: string) {
  return () => (tree: Root) => {
    if (!target || target.line < 1 || !target.query) return;
    const fold = (text: string) => target.ignoreCase ? text.toLowerCase() : text;
    const needle = fold(target.query);
    const length = target.query.length;

    function visit(node: Root | Element, line: number, inPre = false): boolean {
      const position = node.position;
      if (position && (line < position.start.line || line > position.end.line)) return false;
      for (const [index, child] of node.children.entries()) {
        if (child.type === "element") {
          if (visit(child, line, node.type === "element" && node.tagName === "pre")) return true;
          continue;
        }
        if (child.type !== "text" || node.type !== "element") continue;
        let start = child.position?.start.line;
        // Fenced code has a positioned parent, but the text starts one line
        // after the opening fence. Indented code starts on the parent line.
        if (!start && node.tagName === "code" && position) {
          start = position.start.line;
          if (inPre && /^(?:`{3,}|~{3,})/.test(markdown.slice(position.start.offset))) start++;
        }
        if (!start || line < start || (child.position && line > child.position.end.line)) continue;
        const lines = child.value.split("\n");
        const text = lines[line - start];
        if (!text) continue;
        const at = fold(text).indexOf(needle);
        if (at < 0) continue;
        const from = at + lines.slice(0, line - start).reduce((sum, part) => sum + part.length + 1, 0);
        const to = from + length;
        node.children.splice(index, 1,
          { type: "text", value: child.value.slice(0, from) },
          { type: "element", tagName: "mark", properties: { className: ["search-hit-highlight"] },
            children: [{ type: "text", value: child.value.slice(from, to) }] },
          { type: "text", value: child.value.slice(to) });
        return true;
      }
      return false;
    }
    visit(tree, target.line);
  };
}

// Only mark text whose parser offsets can be verified against the current source.
export function markAnswer(tree: Root | Element, markdown: string, start: number, end: number) {
  for (let i = tree.children.length - 1; i >= 0; i--) {
    const child = tree.children[i];
    if (child.type === "element") {
      markAnswer(child, markdown, start, end);
      continue;
    }
    if (child.type !== "text" || tree.type !== "element" || !child.value.trim()) continue;
    let offset = child.position?.start.offset;
    if (offset === undefined && tree.tagName === "code" && tree.position) {
      const { start: from, end: to } = tree.position;
      const at = markdown.slice(from.offset, to.offset).indexOf(child.value.trimEnd());
      if (at >= 0 && from.offset !== undefined) offset = from.offset + at;
    }
    if (offset === undefined || offset >= end || offset + child.value.length <= start ||
      !markdown.startsWith(child.value.trimEnd(), offset)) continue;
    const a = Math.max(0, start - offset), b = Math.min(child.value.length, end - offset);
    if (!child.value.slice(a, b).trim()) continue;
    tree.children.splice(i, 1, sliceMarkdownText(child, 0, a),
      { type: "element", tagName: "mark", properties: { className: ["search-hit-highlight", "answer-hit"] },
        children: [sliceMarkdownText(child, a, b)] },
      sliceMarkdownText(child, b));
  }
}
