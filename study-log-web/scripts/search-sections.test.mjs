import assert from "node:assert/strict";
import test from "node:test";
import { findRootAtxHeadings } from "../lib/day-content.ts";
import { sectionPreviews } from "../lib/search-sections.ts";
import { dayFingerprint } from "../lib/search-fingerprint.ts";

const date = "2026-01-02";
const content = [
  "## " + date, "AB", "### 1. First", ...Array(6).fill("AB first"),
  "### 2. **AB**", "A useful explanation", "#### AB", "~~~js", "### AB", "~~~",
  "### 3. Third", "[go](assets/AB)", "![image](assets/AB.png)"
].join("\r\n");

test("group the whole day before picking a single excerpt, including prose before H3", () => {
  const blocks = [{date,content}];
  const rows = sectionPreviews(blocks, " ab ");
  assert.deepEqual(rows, sectionPreviews([{date, content, outline:findRootAtxHeadings(content)}], "AB"));
  assert.deepEqual(rows.map(r => [r.sectionIndex, r.heading, r.hitLine, r.hitCount, r.sourceOnly]), [
    [-1, undefined, 2, 1, false], [0,"First",4,6,false], [1,"AB",10,3,false], [2,"Third",17,2,true]
  ]);
  assert.deepEqual(rows[2].matches, ["A useful explanation"]);
  assert.equal(rows[0].dayFingerprint, dayFingerprint(content.replaceAll("\r","")));
  assert.notEqual(rows[0].dayFingerprint, dayFingerprint(content.replace("AB", "BA")));
  assert.deepEqual(sectionPreviews(blocks,"AB",{headingsOnly:true}).map(r => r.hitLine), [10]);
  assert.deepEqual(sectionPreviews(blocks, "ab",{ignoreCase:false}), []);
  assert.deepEqual(sectionPreviews(blocks, "  "), []);
  assert.equal(sectionPreviews(blocks,date)[0].hitLine, 1);
});

test("prefer visible text over a hidden URL, retain literal code and untitled days", () => {
  const content = "## " + date + "\n[link](assets/a)\n~~~\n![x](assets/a)\n~~~\n";
  const blocks = [{date,content},{date:"2026-01-03",content:"## 2026-01-03\n[assets](url)"}];
  const rows = sectionPreviews(blocks,"assets");
  const code = sectionPreviews([{ date, content: "输入 `[label](dest)`" }], "dest");
  assert.equal(code[0].sourceOnly, false);
  assert.deepEqual(rows.map(r => [r.date,r.hitLine,r.sourceOnly]), [["2026-01-03",2,false],[date,4,false]]);
  assert.equal(sectionPreviews(blocks,"url")[0].sourceOnly,true);
  const long = "x".repeat(500) + "Q" + "💡".repeat(250);
  assert.equal(sectionPreviews([{date,content:long}], "Q")[0].matches[0], "…xxxxxxxxQ"+"💡".repeat(56)+"…");
});
