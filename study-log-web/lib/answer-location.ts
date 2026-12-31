export type AnswerHit = { body: string; start: number; end: number };
export type AnswerMismatch = "missing" | "changed" | "ambiguous";

export function precedingQuote(before: string) {
  return /(?:原文|原话)(?:写道|为|是)?[：: \t]*“([^”\r\n]+)”[ \t]*$/.exec(before)?.[1].trim();
}

// Older excerpts were flattened before saving. Map the visible characters back
// to Markdown offsets. Do not remove identifier punctuation or fold case.
function project(body: string, references: boolean, plainLinks = false, plainLists = false) {
  const offsets: number[] = [];
  let text = "";
  function append(from: number, to: number) {
    for (let i = from; i < to; i++) {
      const space = /\s/.test(body[i]);
      if (space && text.endsWith(" ")) continue;
      text += space ? " " : body[i];
      offsets.push(i);
    }
  }
  let cursor = 0;
  // Some early snippets retained only the label of a link or image. A saved
  // destination, when present, must still match as well.
  const formatting = /(`|\*\*)([^\n]+?)\1|!?\[([^\]\n]+)\]\([^()\n]+\)|(^[ \t]*\*[ \t]+)|\[S\d+\]/gm;
  for (const match of body.matchAll(formatting)) {
    if ((match[3] && !plainLinks) || (match[4] && !plainLists)) continue;
    if (!match[1] && !match[3] && !match[4] && !references) continue;
    append(cursor, match.index);
    cursor = match.index + match[0].length;
    if (match[1]) {
      const trim = match[1] === "**" && /^`[^`]+`$/.test(match[2]) ? 3 : match[1].length;
      append(match.index + trim, cursor - trim);
    } else if (match[3]) {
      const start = match.index + (match[0].startsWith("!") ? 2 : 1);
      append(start, start + match[3].length);
    }
  }
  append(cursor, body.length);
  return { text, offsets };
}

type Location = { hit: AnswerHit; reason?: never } | { reason: AnswerMismatch; hit?: never };

export function locateAnswer(body: string, excerpt?: string, quote?: string, date?: string, references = false): Location {
  if (!excerpt?.trim()) return { reason: "missing" };
  let context = excerpt.trim();
  if (date && context.startsWith("## " + date + "\n")) context = context.slice(("## " + date).length).trim();
  if (!context || /(^|\n)\[…\](\n|$)/.test(context)) return { reason: "changed" };
  const { text, offsets } = project(body, references, !context.includes("]("), !context.includes("* "));
  const saved = project(context, references).text.trim();
  const desired = quote ? project(quote, false).text.trim() : saved;
  const at = text.indexOf(saved);
  if (!desired || at < 0 || !saved.includes(desired)) return { reason: "changed" };
  const start = text.indexOf(desired);
  if (text.indexOf(desired, start + 1) >= 0) return { reason: "ambiguous" };
  return { hit: { body, start: offsets[start], end: offsets[start + desired.length - 1] + 1 } };
}

export function answerSection<T extends { line: number; level: number }>(hit: AnswerHit, outline: T[]) {
  const line = hit.body.slice(0, hit.start).split("\n").length;
  return outline.filter(item => item.level === 3 && item.line <= line).at(-1);
}
