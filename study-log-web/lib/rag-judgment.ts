import { findRootAtxHeadings } from "./day-content.ts";

export const judgmentRules = [
  "问是否记过，区分标题明确的专节、正文提及和本次未找到。确认专节时写 专节“完整小节标题”[S1]，字面未命中仍可按语义找。日期标题、正文和代码示例不算小节。只有范围完整读取才可确认没有记录。search 或 partial 时，即使限定一天且单条内容完整，其他小节仍可能未返回。只写“本次只查到正文提及”或“本次没找到专节”，不得说“没有单独的小节”。",
  "始终围绕问题的对象作答，同日其他材料无关就略过。问过去版本，今天读到的旧日期日志不能证明当时版本。问现况，核对后续决定和结果，说明直接依据的截止日期，不把旧状态推到今天。一般原理与个人经历分开。",
  "下判断前逐项核对主体、动作、结果与适用条件。保留否定和比较前提，听取介绍不等于亲自实践，计划不等于完成，局部结果不能外推。",
  "关键限定影响结论时，选最短的依据写作 原文“逐字短句”[S1]，引号后立即给编号。改述不用原文引号。把能确认和不能确认的部分放在一起，遵守用户要求的数量和篇幅。"
];

export interface JudgmentSource {
  sourceId: string;
  content: string;
  heading?: string | null;
  title?: string;
  rangeSection?: { heading: string };
  truncated?: boolean;
  chunkId?: string;
}

function sectionMatches(source: JudgmentSource, quote: string, headings: Map<string, Set<string>>) {
  if (source.title !== undefined) return false;
  const title = (text: string) => text.replace(/^\s*\d+(?:\.(?!\d)|、)\s*/, "").trim();
  const declared = source.rangeSection?.heading || source.heading;
  if (declared && declared !== "当日日志" && declared !== "完整日块") return title(declared) === title(quote);
  // A passage can start inside a code fence. Only parse a day from its original start.
  if (source.truncated || source.content.includes("\n[…]\n") ||
    !(source.chunkId?.endsWith(":range:0") || /^##\s+\d{4}-\d\d-\d\d/.test(source.content))) return false;
  if (!headings.has(source.sourceId)) {
    const sections = findRootAtxHeadings(source.content).filter(h => h.level >= 3);
    headings.set(source.sourceId, new Set(sections.map(h => title(h.text))));
  }
  return headings.get(source.sourceId)!.has(title(quote));
}

// Only explicit quotations and section titles are verbatim claims, not quoted terms in general.
export function checkQuotedEvidence(answer: string, citations: { sourceId: string; excerpt?: string }[],
  evidence: JudgmentSource[], excluded: [number, number][]) {
  const sources = new Map(evidence.map(source => [source.sourceId, source]));
  const previews = new Map(citations.map(citation => [citation.sourceId, citation]));
  const headings = new Map<string, Set<string>>();
  let mismatch = false;
  const text = answer.replace(/(专节|原文|原话)(?:写道|为|是)?[：: \t]*“([^”\r\n]+)”([ \t]*(?:\[(S\d+)\]|（引用无效）))/g,
    (match, kind: string, raw: string, marker: string, id: string, offset: number) => {
      if (excluded.some(([start, end]) => offset < end && offset + match.length > start)) return match;
      const source = sources.get(id), preview = previews.get(id), quote = raw.trim();
      if (!id) {
        mismatch = true;
        return kind === "专节" ? "（小节标题未核实）" : "（引文未核实）";
      }
      if (kind === "专节") {
        if (source && preview && quote && sectionMatches(source, quote, headings)) return match;
        mismatch = true;
        return "（小节标题未核实）" + marker;
      }
      if (source && preview && quote) {
        const passage = source.content.split("\n[…]\n").find(part => part.includes(quote));
        if (passage) {
          if (!preview.excerpt?.includes(quote)) {
            const index = passage.indexOf(quote);
            const start = Math.max(0, index - 60);
            preview.excerpt = passage.slice(start, Math.min(start + 480, index + quote.length + 100))
              .replace(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "").trim();
          }
          return match;
        }
        if (quote === source.heading || quote === source.title) return match;
      }
      mismatch = true;
      return "（引文未核实）" + marker;
    });
  return { text, mismatch };
}

// Scope checks apply only to the answer's own assertions, never to examples or verbatim evidence.
export function groundedProse(answer: string, excluded: [number, number][], supplement: number) {
  const body = supplement < 0 ? answer : answer.slice(0, supplement);
  let from = 0, text = "";
  for (const [start, end] of excluded) {
    if (start >= body.length) break;
    text += body.slice(from, start) + " ";
    from = end;
  }
  return (text + body.slice(from)).replace(/“[^”\r\n]*”|「[^」\r\n]*」/g, " ");
}

export function sectionAbsenceWarning(prose: string): string | undefined {
  const absolute = /(?<!有)(?:没有|未曾?|从未|不存在)(?:单独|独立|专门|另行|另)?(?:设置|设立|开设|写过|写成|列为|单列|设|写)?(?:一个)?(?:独立|单独|专门)?的?(?:小节|专节|独立标题)/;
  for (const sentence of prose.split(/[。！？\n]/)) {
    const match = absolute.exec(sentence);
    if (match && !/(?:不能|无法|不足以|并非|不代表|不等于|不说明|并不意味着|是否|有没有)[^，。]{0,10}$/.test(sentence.slice(0, match.index))) {
      return "本次只查阅了部分记录，无法确认是否另有专节。";
    }
  }
}

export function dateCitationWarning(answer: string, citations: { sourceId: string; date?: string }[]): string | undefined {
  const dates = new Map(citations.map((citation) => [citation.sourceId, citation.date]));
  let inCode = false;
  for (const line of answer.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (/^(`{3,}|~{3,})/.test(trimmed)) { inCode = !inCode; continue; }
    if (inCode) continue;
    const tableDate = trimmed.startsWith("|") ? trimmed.split("|").map((cell) => cell.trim())
      .find((cell) => /^\d{4}-\d{2}-\d{2}$/.test(cell)) : undefined;
    const leading = trimmed.replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "").replace(/^\*\*/, "");
    const leadingDate = leading.match(/^(\d{4}-\d{2}-\d{2})(?=\D|$)/)?.[1];
    const chineseDate = leading.match(/^(?:(\d{4})\s*年\s*)?(\d{1,2})\s*月\s*(\d{1,2})\s*日/);
    const date = tableDate || leadingDate;
    if (!date && !chineseDate) continue;
    const cited = [...line.matchAll(/\[(S\d+)\]/g)].map((match) => dates.get(match[1])).filter((value): value is string => Boolean(value));
    // Omitted years are ambiguous across years; compare month/day without inventing a year.
    const matches = date ? cited.includes(date) : cited.some(value =>
      (!chineseDate![1] || value.startsWith(`${chineseDate![1]}-`)) && value.slice(5) === `${chineseDate![2].padStart(2, "0")}-${chineseDate![3].padStart(2, "0")}`);
    if (cited.length > 0 && !matches) return "这行日期与引用来源的日块日期不同，请核对是否为事后记录或错引。";
  }
  return undefined;
}
