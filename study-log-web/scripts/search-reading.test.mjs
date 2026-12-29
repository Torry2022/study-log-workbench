import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { sectionPreviews } from "../lib/search-sections.ts";
import { locateSearchHits } from "../lib/search-reading.ts";
import { createTextHighlightPlugin, sliceMarkdownText } from "../lib/search-highlight.ts";

const date = "2026-04-05";
const full = body => "## " + date + "\r\n\r\n" + body;
function selections(body, query, scope = "all", ignoreCase = true) {
  return sectionPreviews([{ date, content: full(body) }], query, { headingsOnly: scope === "heading", ignoreCase })
    .map(row => ({ ...row, query, scope, ignoreCase }));
}
function render(body, search, hit) {
  const plugin = createTextHighlightPlugin({ ...search, line: hit.line }, body);
  return renderToStaticMarkup(createElement(ReactMarkdown, { remarkPlugins: [remarkGfm], rehypePlugins: [plugin] }, body));
}

test("opening a later section selects its own line and navigation covers the full day", () => {
  const body = ["token before headings", "### 1. First", ...Array(6).fill("token here"),
    "### 2. Second", "start token", "end TOKEN", "#### Nested token", "~~~ts", "### token", "TOKEN", "~~~",
    "### 3. Third", "[link](assets/token.png)"].join("\r\n");
  const search = selections(body, "token")[2];
  const { hits, initial } = locateSearchHits(full(body), body, search);
  assert.equal(initial, 7);
  assert.equal(hits[initial].line, 10);
  assert.equal(hits.length, 13);
  assert.equal(hits[initial + 3].heading, "Second");
  assert.equal(hits.at(-1).heading, "Third");
  assert.match(render(body, search, hits[initial + 1]), /end <mark class="search-hit-highlight">TOKEN<\/mark>/);
  assert.match(render(body, search, hits[initial + 4]), /### token\r?\n<mark class="search-hit-highlight">TOKEN<\/mark>/);
  assert.doesNotMatch(render(body, search, hits.at(-1)), /<mark/);
  assert.equal(hits.at(-1).raw, "[link](assets/token.png)");
});

test("heading scope honors letter case and ignores nested titles and code", () => {
  const body = ["### 1. Token", "Token", "#### Token", "~~~", "### Token", "~~~", "### token", "### 2. Token", "Body"].join("\n");
  const search = selections(body, "Token", "heading", false)[1];
  const { hits, initial } = locateSearchHits(full(body), body, search);
  assert.deepEqual(hits.map(h => h.line), [1, 8]);
  assert.equal(initial, 1);
  assert.match(render(body, search, hits[initial]), /2\. <mark class="search-hit-highlight">Token<\/mark>/);
});

test("a changed day or draft needs a unique verified match, even if the old line still matches", () => {
  const body = "### One\nBefore token\n### Two\nAfter token";
  const search = selections(body, "token")[1];
  const moved = body.replace("### Two", "Extra token\nExtra token\n### Two");
  const result = locateSearchHits(full(body), moved, search);
  assert.equal(result.hits[result.initial].line, 6);
  const replaced = body.replace("After", "Different");
  assert.equal(locateSearchHits(full(replaced), replaced, search), null);
  assert.equal(locateSearchHits(full(body), body + "\n### Two\nAfter token", search), null);
  assert.equal(locateSearchHits(full(body), "### One\nBefore token", search), null);
});

test("date headers, legacy responses, tables, indented code and source-only lines stay distinct", () => {
  const body = ["Title | Value", "--- | ---", "token | one", "token | two", "", "    token here", "",
    "![图](assets/token.png)", "", "token appears later"].join("\n");
  const legacy = { date, query: "token", matches: ["token | one"], scope: "all", ignoreCase: true };
  const { hits, initial } = locateSearchHits(full(body), body, legacy);
  assert.equal(initial, 0);
  assert.match(render(body, legacy, hits[1]), /<td><mark class="search-hit-highlight">token<\/mark><\/td><td>two/);
  assert.match(render(body, legacy, hits[2]), /<code><mark class="search-hit-highlight">token<\/mark> here/);
  assert.doesNotMatch(render(body, legacy, hits[3]), /<mark/);
  const dateResult = locateSearchHits(full(body), body, selections(body, date)[0]);
  assert.ok(dateResult.hits[dateResult.initial].line <= 0);
});

test("split inline text keeps the source line after a CJK bold label or a wiki link", () => {
  const value = "检索项在上行\n**A+**这里也有检索项\n[[2026-01-01|目标]]检索项";
  const text = { type: "text", value, position: { start: { line: 2, column: 1, offset: 5 } } };
  const start = value.indexOf("**");
  const link = value.indexOf("[[");
  const afterLink = value.indexOf("]]") + 2;
  const parts = [
    sliceMarkdownText(text, 0, start),
    sliceMarkdownText(text, start + 2, start + 4),
    sliceMarkdownText(text, start + 6, link),
    sliceMarkdownText(text, link, afterLink, "目标"),
    sliceMarkdownText(text, afterLink)
  ];
  assert.deepEqual(parts.map(p => p.position.start.line), [2, 3, 3, 4, 4]);
  const tree = { type: "root", children: [{ type: "element", tagName: "p", children: parts }] };
  createTextHighlightPlugin({ query: "检索项", ignoreCase: false, line: 3 }, value)()(tree);
  assert.deepEqual(parts.map(p => p.tagName || p.value), ["检索项在上行\n", "A+", "这里也有", "mark", "\n", "目标", "检索项"]);
});
