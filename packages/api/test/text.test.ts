import assert from "node:assert/strict";
import { test } from "node:test";
import { jsonOf, listKey } from "../src/text.ts";

test("the JSON of props is that of JSON.stringify, also with a toJSON on the prototypes", () => {
  const value = JSON.parse('{"b":1,"2":[],"1":{},"a":[1.5,-0,"\\ud800\\u2028\\"x",null,true,[[{"z":"中"}]]],"__proto__":{"c":1e300},"toJSON":"own"}') as unknown;
  const expected = JSON.stringify(value);
  for (const prototype of [{}, Array.prototype, Object.prototype]) {
    Object.defineProperty(prototype, "toJSON", { configurable: true, value: () => [] });
    try {
      assert.equal(jsonOf(value), expected);
    } finally {
      Reflect.deleteProperty(prototype, "toJSON");
    }
  }
});

test("different lists have different keys", () => {
  const lists = [[], [""], ["", ""], ["a"], ["a", "b"], ["ab"], ["a1 b"], ["1 a"], ["b", "a"], ["a", ""], ["", "a"], ["a", "1 b"]];
  assert.equal(new Set(lists.map(listKey)).size, lists.length);
});
