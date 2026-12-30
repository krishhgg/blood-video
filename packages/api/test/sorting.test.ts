// The order of names in English, against what Chrome said. fixtures/sorting has the cases and the script that asked it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
// Puts our localeCompare() and Intl in place of those of Node.
import "../src/setup.ts";
import { problemsWhileLoading } from "../src/environment.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import { CHARACTERS, EXPECTED, KEPT, RANDOM } from "./fixtures/sorting/cases.mjs";

type Options = Intl.CollatorOptions | undefined;
const expected = EXPECTED as [a: string, b: string, options: Options, result: number][];
type Random = [a: string, b: string, options: Options][];
const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as { expected: number[]; order: string[]; same: boolean; random: string };
const [seen, kept] = [read("observed-sorting.json"), read("observed-sorting-kept.json")];

test("this is not Node's own order", () => {
  assert.doesNotMatch(Function.prototype.toString.call("".localeCompare), /native code/);
  assert.throws(() => "a".localeCompare("b", "de"), /only English/);
  takeNoted();
});
test("the characters are in the order that Chrome has", () => {
  assert.equal([...(CHARACTERS as string[])].reverse().sort((a, b) => a.localeCompare(b, "en")).join(""), seen.order.join(""));
  assert.equal(seen.order.join("").length, 95);
});
test("what was written down before the recording is what Chrome says, and what we say", () => {
  assert.deepEqual(expected.map(([, , , result]) => result), seen.expected);
  assert.deepEqual(expected.map(([a, b, options]) => a.localeCompare(b, "en", options)), seen.expected);
});
test("6000 random pairs, and 6000 that were made after the code was finished", () => {
  const results = `${seen.random} ${kept.random}`.split(" ").map(Number);
  assert.equal(results.length, 12000);
  const wrong: unknown[] = [];
  for (const [at, [a, b, options]] of ([...RANDOM, ...KEPT] as Random).entries()) {
    if (new Intl.Collator("en", options).compare(a, b) !== results[at] || a.localeCompare(b, "en", options) !== results[at]) wrong.push([a, b, options, results[at]]);
  }
  assert.deepEqual(wrong, []);
  assert.ok(seen.same);
});
test("what is not supported is named, and wrong values are a RangeError", () => {
  const refused: [run: () => unknown, feature: string][] = [
    [() => Intl.Collator("en", { usage: "search" }), "usage of Intl.Collator()"], [() => Intl.Collator("en", { ignorePunctuation: true }), "ignorePunctuation of Intl.Collator()"],
    [() => Intl.Collator("en", { caseFirst: "upper" }), "caseFirst of Intl.Collator()"], [() => "é".localeCompare("e", "en"), "String.localeCompare() of a text with other characters than those of ASCII"],
    [() => "a\n".localeCompare("a", "en"), "String.localeCompare() of a text with other characters than those of ASCII"],
    [() => "1".repeat(101).localeCompare("2", "en", { numeric: true }), "String.localeCompare() of a number with more than 100 digits"],
  ];
  for (const [run, feature] of refused) assert.throws(run, (error: Error) => refusalOf(error)?.code === "BV3007" && refusalOf(error)?.feature === feature);
  assert.equal("1".repeat(101).localeCompare("2", "en"), -1);
  assert.throws(() => Intl.Collator("en", { sensitivity: "big" as never }), RangeError);
  takeNoted();
});
test("values and ways to call it", () => {
  const { compare } = new Intl.Collator("en-US", { numeric: true, sensitivity: "base" });
  assert.deepEqual(["b10.ts", "B2.ts", "a.ts", "README.md"].sort(compare), ["a.ts", "B2.ts", "b10.ts", "README.md"]);
  assert.deepEqual([compare(10 as never, 9 as never), "undefined".localeCompare(undefined as never, "en")], [1, 0]);
  assert.throws(() => String.prototype.localeCompare.call(null as never, "a"), TypeError);
  assert.deepEqual(takeNoted(), []);
});
test("a call that names no language is English, with one warning for each kind of call", () => {
  const before = problemsWhileLoading().length;
  for (let i = 0; i < 3; i++) assert.deepEqual(["a".localeCompare("B"), new Intl.Collator().compare("b", "A")], [-1, 1]);
  const found = problemsWhileLoading().slice(before);
  assert.deepEqual(found.map(({ code, severity, feature }) => [code, severity, feature]), ["String.localeCompare()", "Intl.Collator()"].map((name) => ["BV3008", "warning", name]));
  assert.match(found[0]!.message, /the order is that of the language/);
});
