// Numbers as English text, against what Chrome wrote. fixtures/numbers has the cases and the script that asked it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
// Puts our toLocaleString() and Intl in place of those of Node.
import "../src/setup.ts";
import { problemsWhileLoading } from "../src/environment.ts";
import { takeNoted } from "../src/problem.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import { EXPECTED, KEPT, RANDOM, WRONG } from "./fixtures/numbers/cases.mjs";

type Options = Intl.NumberFormatOptions | undefined;
const expected = EXPECTED as [value: number | bigint, options: Options, text: string][];
type Random = [value: number, options: Options][];
const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as { expected: string[]; wrong: string[]; same: boolean; random: string[] };
const [seen, kept] = [read("observed-numbers.json"), read("observed-numbers-kept.json")];

test("this is not Node's own text", () => {
  for (const call of [(1).toLocaleString, (1n).toLocaleString]) assert.doesNotMatch(Function.prototype.toString.call(call), /native code/);
  assert.throws(() => (1).toLocaleString("de"), /BV3007|only English/);
  takeNoted();
});
test("what was written down before the recording is what Chrome writes, and what we write", () => {
  assert.deepEqual(expected.map(([, , text]) => text), seen.expected);
  assert.deepEqual(expected.map(([value, options]) => (value as number).toLocaleString("en-US", options)), seen.expected);
});
test("3000 random numbers, and 3000 that were made after the code was finished", () => {
  assert.deepEqual([seen.random.length, kept.random.length], [3000, 3000]);
  const wrong: unknown[] = [];
  const texts = [...seen.random, ...kept.random];
  for (const [at, [value, options]] of ([...RANDOM, ...KEPT] as Random).entries()) {
    const wanted = texts[at];
    if (value.toLocaleString("en-US", options) !== wanted || new Intl.NumberFormat("en-US", options).format(value) !== wanted) wrong.push([value, options, wanted]);
  }
  assert.deepEqual(wrong, []);
  assert.ok(seen.same);
});
test("options that a browser refuses with a RangeError", () => {
  assert.ok(seen.wrong.every((name) => name === "RangeError"));
  for (const options of WRONG as Options[]) assert.throws(() => (1).toLocaleString("en-US", options), RangeError);
  assert.throws(() => (1).toLocaleString("en-US", null as never), TypeError);
});
test("names, values and ways to call it", () => {
  const { format } = Intl.NumberFormat(["en-US", "de"], { maximumFractionDigits: 1, style: "decimal", currency: undefined });
  assert.deepEqual([1234.56, "12.34", null, undefined, true, 5n].map((value) => format(value as never)), ["1,234.6", "12.3", "0", "NaN", "1", "5"]);
  assert.deepEqual([[1, 2.5].map((value) => value.toLocaleString("en")), new Number(1e3).toLocaleString("EN-us")], [["1", "2.5"], "1,000"]);
  assert.throws(() => Number.prototype.toLocaleString.call("1" as never), TypeError);
  assert.deepEqual(takeNoted(), []);
});
test("a call that names no language is English, with one warning for each kind of call", () => {
  const before = problemsWhileLoading().length;
  for (let i = 0; i < 3; i++) assert.deepEqual([(1234.5).toLocaleString(), (5n).toLocaleString("default"), new Intl.NumberFormat().format(1e4)], ["1,234.5", "5", "10,000"]);
  const found = problemsWhileLoading().slice(before);
  assert.deepEqual(found.map(({ code, severity, feature }) => [code, severity, feature]), ["Number.toLocaleString()", "BigInt.toLocaleString()", "Intl.NumberFormat()"].map((name) => ["BV3008", "warning", name]));
  assert.match(found[0]!.fix, /toLocaleString\("en-US"\)/);
});
