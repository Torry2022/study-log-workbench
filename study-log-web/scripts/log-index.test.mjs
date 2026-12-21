import test from "node:test";
import assert from "node:assert/strict";
import { indexLogFile, dayHeadings } from "../lib/log-index.ts";
import { findLevelTwoHeadings, findRootAtxHeadings, stripTrailingStructuralSeparator } from "../lib/day-content.ts";

test("a second pass over six years reuses ranges but detects same-length changes without holding text", () => {
  const file = "2020-01_学习日志.md";
  const source = "## 2020-01-01\n\n### Original title\n\nOriginal text\n";
  const original = indexLogFile(file, source);
  for (let i = 1; i < 72; i++) {
    const month = new Date(Date.UTC(2020, i)).toISOString().slice(0, 7);
    indexLogFile(month + "_学习日志.md", source.replace("2020-01", month));
  }
  assert.equal(indexLogFile(file, source), original);
  assert.ok(!JSON.stringify(original).includes("Original"));
  const changed = source.replace("Original title", "Modified title");
  assert.equal(changed.length, source.length);
  const fresh = indexLogFile(file, changed);
  assert.notEqual(fresh, original);
  assert.equal(dayHeadings(changed.trimEnd(), fresh[0])[1].text, "Modified title");
});

test("the file index agrees with parsing each day, including structural and literal separators", () => {
  for (const eol of ["\n", "\r\n"]) {
    const source = [
      "## 2024-02-29", "", "### 1. **正文** ###", "", "#### 示例",
      "~~~md", "## 2024-01-01", "### fenced", "---", "~~~", "", "  ---  ", "",
      "## 2024-02-27", "> ### quote", "", "- entry", "  ### nested", "", "subtitle", "---", "",
      "## 2024-02-26", "### 末尾    ", "", "###    ", "",
      "## 2024-02-25", "### 2. section", "", "~~~", "### not a heading", "---", ""
    ].join(eol);
    const ranges = indexLogFile("2024-02_学习日志.md", source);
    const original = findLevelTwoHeadings(source);
    assert.equal(ranges.length, 4);
    for (const [i, day] of ranges.entries()) {
      const expected = stripTrailingStructuralSeparator(source.slice(original[i].start, original[i + 1]?.start));
      const body = source.slice(day.start, day.bodyEnd).trimEnd();
      assert.equal(body, expected);
      assert.deepEqual(dayHeadings(body, day), findRootAtxHeadings(expected));
    }
  }
});

test("rotating four six-year roots and scanning a fifth root preserves the others' ranges", () => {
  const index = (workspace, month) => {
    const ym = new Date(Date.UTC(2020, month)).toISOString().slice(0, 7);
    return indexLogFile(`${workspace}/${ym}_学习日志.md`, `## ${ym}-01\n\n### Example\n${workspace}`);
  };
  const roots = ["one", "two", "three", "four"];
  const initial = roots.map(root => Array.from({ length: 73 }, (_, i) => index(root, i)));
  for (let i = 0; i < 300; i++) index("busy", i);
  for (const [n, root] of roots.entries()) {
    for (const [i, ranges] of initial[n].entries()) assert.equal(index(root, i), ranges);
  }
});
