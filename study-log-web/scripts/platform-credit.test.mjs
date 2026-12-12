import test from "node:test";
import assert from "node:assert/strict";
import { creditIssue, selectModel } from "../lib/platform-credit.ts";

test("model selection respects reservation limits without silently replacing an explicit choice", () => {
  const models = [{ id: "first", blocked: "site" }, { id: "second", blocked: "member" }, { id: "third" }];
  assert.equal(selectModel(models, ""), "third");
  assert.equal(selectModel(models, "second"), "second");
  assert.equal(selectModel([], "second"), "");
  assert.equal(selectModel([models[2]], "second"), "");
  assert.match(creditIssue(models[0], 1), /服务额度/);
  assert.match(creditIssue(models[1], 1), /剩余额度/);
  assert.match(creditIssue(models[2], 0), /暂无可用额度/);
  assert.equal(creditIssue(models[2], 1), "");
});
