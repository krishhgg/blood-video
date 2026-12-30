// toLocaleString() of lists, against V8's own. A new context has functions that our setup has not replaced.
import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import "../src/setup.ts";
import { takeNoted } from "../src/problem.ts";

/** Each is code, so that both sides make the list with functions of their own. */
const CASES = [
  "[].toLocaleString('en-US')",
  "[1, 2].toLocaleString('en-US')",
  "[1234.5, -0, NaN, 1e21, 12345678901234567890n].toLocaleString('en-US')",
  "[1234.567, 2].toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })",
  "new Int8Array(1).toLocaleString('en-US')",
  "new Float64Array([1234.5, 0.1]).toLocaleString(['en-US'], { maximumFractionDigits: 0 })",
  "new BigInt64Array([10000n]).toLocaleString('en-US')",
  "[undefined, 1, null, 'text', true, , { a: 1 }].toLocaleString('en-US')",
  "[[1000, 2], [], [[3000]]].toLocaleString('en-US')",
  "[new Date(0)].toLocaleString('en-US', { timeZone: 'UTC' })",
  "{ const list = [1, 2]; list.push(list, 3); list.toLocaleString('en-US'); }",
  "{ const one = [1]; [one, one].toLocaleString('en-US'); }",
  "Array.prototype.toLocaleString.call({ length: 2.9, 0: 1000, 1: 'b', 2: 'c' }, 'en-US')",
  "Array.prototype.toLocaleString.call({ length: -1, 0: 1 }, 'en-US')",
  "Array.prototype.toLocaleString.call('ab', 'en-US')",
  "[{ toLocaleString: (...given) => JSON.stringify(given) }].toLocaleString('en-US', { a: 1 })",
  "[{ toLocaleString: () => 5 }].toLocaleString('en-US')",
  "{ const list = [{ toLocaleString() { throw new RangeError(); } }]; try { list.toLocaleString('en-US'); } catch {} list[0] = 7; list.toLocaleString('en-US'); }",
];
const WRONG = [
  "Array.prototype.toLocaleString.call(null)",
  "Object.getPrototypeOf(Int8Array.prototype).toLocaleString.call([1])",
  "[Object.create(null)].toLocaleString('en-US')",
  "[Symbol()].toLocaleString.call({ length: 1, 0: { toLocaleString: () => Symbol() } })",
  "new Array.prototype.toLocaleString()",
];
const ours = (code: string): unknown => (0, eval)(code);
const nameOf = (run: () => unknown): string => {
  try {
    return `no error, but ${String(run())}`;
  } catch (error) {
    return (error as Error).name;
  }
};

test("lists give the text that V8 gives", () => {
  assert.doesNotMatch(Function.prototype.toString.call([].toLocaleString), /native code/);
  assert.deepEqual(CASES.map((code) => [code, ours(code)]), CASES.map((code) => [code, runInNewContext(code)]));
  assert.deepEqual(WRONG.map((code) => nameOf(() => ours(code))), WRONG.map((code) => nameOf(() => runInNewContext(code))));
  assert.deepEqual(WRONG.map((code) => nameOf(() => ours(code))), WRONG.map(() => "TypeError"));
  assert.deepEqual(takeNoted(), []);
});
test("a value that is refused is refused in a list too, and the list can be written again", () => {
  const list = [1, 2];
  assert.throws(() => list.toLocaleString("de"), /BV3007|only English/);
  assert.equal(list.toLocaleString("en"), "1,2");
  takeNoted();
});
