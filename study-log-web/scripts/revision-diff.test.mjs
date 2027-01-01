import assert from "node:assert/strict";
import { test } from "node:test";
import { compareRevision, takeChanges } from "../lib/revision-diff.ts";

const pick = (parts, test) => takeChanges(parts, new Set(parts.flatMap((p, i) => p.changed && test(p) ? [i] : [])));

test("choose one local correction and keep the six newer sections, including their attachment", () => {
  const base = "### 一\n\n初稿";
  const local = "### 一\n\n更正";
  const six = [2, 3, 4, 5, 6, 7].map(i => "\n\n### " + i + "\n\n段落 " + i + "  \n![图](image.png)").join("");
  const parts = compareRevision(base + six, local, base);
  assert.equal(pick(parts, p => p.origin === "local"), local + six);
  assert.equal(parts.filter(p => p.origin === "saved").length, 6);
  assert.equal(pick(parts, () => true), local);
  const history = compareRevision(local + six, base);
  assert.equal(pick(history, p => p.section === "7"), (local + six).split("\n\n### 7")[0]);
});

test("both changed a sentence, no default choice, no attribution for repeated headings", () => {
  const parts = compareRevision("甲", "乙", "丙");
  assert.equal(parts[0].origin, "both");
  assert.equal(takeChanges(parts, new Set()), "甲");
  const repeated = "### A\n\n一\n\n### A\n\n二";
  const ambiguous = compareRevision(repeated, repeated.replace("一","三"), repeated);
  assert.ok(ambiguous.filter(p => p.changed).every(p => p.origin === "unknown"));
  assert.equal(compareRevision("今", "昨")[0].origin, "unknown");
});

test("paragraph selection keeps unrelated unsaved edits and fenced code intact", () => {
  const code = "\n\n~~~md\n### 代码\n\n    缩进\n~~~";
  const current = "新稿  \n换行\n\n中间" + code + "\n\n刚写的段落";
  const parts = compareRevision(current, "旧稿\n\n中间" + code.replace("缩进", "测试"));
  assert.equal(pick(parts, p => p.incoming === "旧稿"), current.replace("新稿  \n换行","旧稿"));
  assert.ok(parts.find(p => p.current.includes("~~~"))?.incoming.includes("### 代码"));
});

test("insert and remove first block without fusing neighbors or losing whitespace", () => {
  const from = "首段\n\n第二段\n\n第三段";
  const to = "第二段\n\n第三段";
  const remove = compareRevision(from, to);
  assert.equal(remove.filter(p => p.changed).length, 1);
  assert.equal(pick(remove, p => p.current.includes("首段")), to);
  assert.equal(pick(compareRevision(to, from), p => p.incoming.includes("首段")), from);
  for (const a of ["", "  ", "    code\n", from, "引言\n\n### A\n\n同", "### B\n\n末\n", "### A\n\n同"]) {
    for (const b of [to, "", "    code", "### A\n\n同", "\n\n", "前言\n\n" + a]) {
      const parts = compareRevision(a, b);
      assert.equal(takeChanges(parts, new Set()), a);
      assert.equal(pick(parts, () => true), b);
    }
  }
});
