import { diffArrays } from "diff";
import { unified } from "unified";
import remarkParse from "remark-parse";

export interface RevisionPart {
  current: string;
  incoming: string;
  section: string;
  changed: boolean;
  origin: "local" | "saved" | "both" | "unknown";
}

interface Section { title: string; blocks: string[]; text: string }
const parser = unified().use(remarkParse);

// Retain the original slices. A code fence, list or block quote is one unit,
// even when its contents include blank lines or heading-like text.
function sections(text: string) {
  const result: Section[] = [];
  let end = 0;
  for (const node of parser.parse(text).children) {
    const start = node.position!.start.offset!;
    const next = node.position!.end.offset!;
    const title = node.type === "heading" && node.depth === 3
      ? text.slice(start, next).replace(/^###\s*/, "").replace(/\s+#+$/, "").trim() : "";
    if (!result.length || title) result.push({ title, blocks: [], text: "" });
    result.at(-1)!.blocks.push(text.slice(end, next));
    end = next;
  }
  if (!result.length && text) result.push({ title: "", blocks: [""], text: "" });
  const last = result.at(-1);
  if (last) last.blocks[last.blocks.length - 1] += text.slice(end);
  const unique = new Map<string, Section | null>();
  for (const section of result) {
    section.text = section.blocks.join("");
    unique.set(section.title, unique.has(section.title) ? null : section);
  }
  return { result, unique };
}

function align<T>(a: T[], b: T[], key: (item: T) => string, add: (left?: T, right?: T) => void, pair: boolean) {
  const diff = diffArrays(a.map(key), b.map(key), { maxEditLength: 600 });
  let i = 0, j = 0, removed = 0, added = 0;
  function flush() {
    if (pair) while (removed && added) { add(a[i++], b[j++]); removed--; added--; }
    while (removed > 0) { add(a[i++]); removed--; }
    while (added > 0) { add(undefined, b[j++]); added--; }
  }
  if (!diff) { removed = a.length; added = b.length; }
  for (const change of diff ?? []) {
    if (change.removed) removed += change.count;
    else if (change.added) added += change.count;
    else {
      flush();
      for (let n = 0; n < change.count; n++) add(a[i++], b[j++]);
    }
  }
  flush();
}

const withoutGap = (s: string) => s.replace(/^(?:[ \t]*\n)+/, "");

export function compareRevision(current: string, incoming: string, base?: string): RevisionPart[] {
  const left = sections(current), right = sections(incoming);
  const original = base === undefined ? undefined : sections(base);
  const parts: RevisionPart[] = [];
  let hasCurrent = false, hasIncoming = false;
  align(left.result, right.result, s => s.title, (a, b) => {
    const section = (a ?? b)!.title;
    let origin: RevisionPart["origin"] = "unknown";
    if (original && [original, left, right].every(side => side.unique.get(section) !== null)) {
      const before = original.unique.get(section);
      const value = (item?: Section) => item && withoutGap(item.text);
      const local = value(right.unique.get(section) ?? undefined) !== value(before ?? undefined);
      const saved = value(left.unique.get(section) ?? undefined) !== value(before ?? undefined);
      if (local || saved) origin = local && saved ? "both" : local ? "local" : "saved";
    }
    function emit(current = "", incoming = "") {
      // Moving the first block adds/removes its separator, not a second edit.
      const movedStart = hasCurrent !== hasIncoming && current && incoming && withoutGap(current) === withoutGap(incoming);
      parts.push({ current, incoming, section, changed: current !== incoming && !movedStart, origin });
      hasCurrent ||= !!current;
      hasIncoming ||= !!incoming;
    }
    if ((!a || !b) && section) emit(a?.text, b?.text);
    else align(a?.blocks ?? [], b?.blocks ?? [], withoutGap, emit, true);
  }, false);
  return parts;
}

export function takeChanges(parts: RevisionPart[], selected: ReadonlySet<number>): string {
  if (!selected.size) return parts.map(p => p.current).join("");
  if (parts.every((p, i) => !p.changed || selected.has(i))) return parts.map(p => p.incoming).join("");
  let result = "";
  let leftStarted = false, rightStarted = false;
  for (const [i, part] of parts.entries()) {
    const useRight = selected.has(i);
    const chunk = useRight ? part.incoming : part.current;
    const hadPrefix = useRight ? rightStarted : leftStarted;
    if (chunk) {
      if (!result && hadPrefix) result = withoutGap(chunk);
      else if (result && !hadPrefix) result += "\n\n" + chunk;
      else result += chunk;
    }
    leftStarted ||= !!part.current;
    rightStarted ||= !!part.incoming;
  }
  return result;
}
