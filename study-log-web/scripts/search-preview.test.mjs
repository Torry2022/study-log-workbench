import assert from "node:assert/strict";
import test from "node:test";
import { searchPreviews } from "../lib/search-preview.ts";

test("search previews keep the matched text, bound the context and preserve the full result", () => {
  const date = "2026-10-22";
  const line = "🪐".repeat(25) + "FilterID" + "后".repeat(500);
  const raw = { date, matches: [line, "another FilterID"], headings: ["details"] };
  const excerpt = "…" + "🪐".repeat(8) + "FilterID" + "后".repeat(56) + "…";
  assert.deepEqual(searchPreviews([raw], " filterid ", true), [{ date, matches: [excerpt] }]);
  assert.deepEqual(raw.matches, [line, "another FilterID"]);
  const sensitive = "a".repeat(90) + "TOKEN token";
  assert.deepEqual(searchPreviews([{ date, matches: [sensitive] }], "token", false), [
    { date, matches: ["…aaTOKEN token"] }
  ]);
});
