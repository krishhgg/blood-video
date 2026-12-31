// What we do ourselves must be what the engine's own function does, and everything else a refusal.
import assert from "node:assert/strict";
import { test } from "node:test";
import { CLONES } from "./fixtures/window/questions.ts";
import { getCanonicalLocales, structuredClone as cloned } from "../src/language.ts";
import { takeNoted } from "../src/problem.ts";

const refusal = (run: () => unknown): string => {
  assert.throws(run, { name: "Refusal" });
  const [found, ...others] = takeNoted();
  assert.deepEqual([found?.code, others], ["BV3007", []]);
  return found!.feature;
};

test("structuredClone() makes the copy that Node makes", () => {
  const shared = { deep: [1, { two: 2n }] };
  const loop: Record<string, unknown> = { shared, again: shared, list: [shared] };
  loop["self"] = loop;
  const values = [1, "text", null, undefined, true, NaN, -0, 5n, [], {}, [1, , 3], new Array(4), Object.assign([1], { extra: "x" }), Object.assign(new Array(4), { 9: 1 }), { a: undefined }, Object.assign(Object.create(null) as object, { a: 1 }),
    JSON.parse('{"__proto__":{"a":1},"constructor":2}') as object, Object.freeze({ a: Object.freeze([1]) }), { get read() { return [1]; } }, Object.defineProperty({ [Symbol("s")]: 1, seen: 1 }, "hidden", { value: 1 }), loop];
  for (const value of values) assert.deepStrictEqual(cloned(value), structuredClone(value));
  const copy = cloned(loop) as typeof loop;
  assert.ok(copy !== loop && copy["self"] === copy && copy["shared"] !== shared && copy["again"] === copy["shared"] && (copy["list"] as unknown[])[0] === copy["shared"]);
  assert.deepEqual(Object.getOwnPropertyDescriptor(cloned(Object.freeze({ a: 1 })), "a"), { value: 1, writable: true, enumerable: true, configurable: true });
});

test("structuredClone() refuses what is not plain data, at any depth", () => {
  class Point {}
  class List extends Array {}
  for (const value of [new Date(0), /a/, new Uint8Array(1), new ArrayBuffer(1), new Point(), new List(), Object.create({ a: 1 })]) {
    for (const held of [value, { a: [value] }]) assert.equal(refusal(() => cloned(held)), "structuredClone() of an object of a class");
  }
  assert.equal(refusal(() => cloned(new Set([new Date(0)]))), "structuredClone() of an object of a class");
  assert.equal(refusal(() => cloned(new Error("a", { cause: 1 }))), "structuredClone() of an error with a cause");
  assert.equal(refusal(() => cloned([() => 1])), "structuredClone() of a function");
  assert.equal(refusal(() => cloned({ a: Symbol("s") })), "structuredClone() of a symbol");
});

test("structuredClone() leaves out what a getter has deleted by then", () => {
  const make = () => {
    const one = { get first() { delete (one as { second?: number }).second; return 1; }, second: 2, third: 3 };
    return one;
  };
  assert.deepStrictEqual(cloned(make()), structuredClone(make()));
  assert.deepEqual(Object.keys(cloned(make()) as object), ["first", "third"]);
});

test("structuredClone() takes empty options and refuses others", () => {
  for (const options of [undefined, null, {}, { transfer: undefined }, { transfer: [] }]) assert.deepEqual(cloned({ a: 1 }, options), structuredClone({ a: 1 }, options as never));
  const buffer = new ArrayBuffer(8);
  for (const options of [{ transfer: [buffer] }, { transfer: [1] }, { transfer: 5 }, { transfer: null }, 5, "text"]) assert.equal(refusal(() => cloned({ a: 1 }, options)), "structuredClone() with options");
  assert.equal(buffer.byteLength, 8);
  assert.throws(() => cloned(...([] as unknown as [unknown])), TypeError);
  assert.throws(() => (structuredClone as () => unknown)(), TypeError);
});

test("Intl.getCanonicalLocales() gives what Node gives, or refuses", () => {
  const letters = [..."abcdefghijklmnopqrstuvwxyz"];
  const pairs = letters.flatMap((a) => letters.map((b) => a + b));
  const wrong: string[] = [];
  let refused = 0;
  const compare = (code: string) => {
    let ours: string[];
    try {
      ours = getCanonicalLocales(code);
    } catch {
      refused++;
      return;
    }
    const theirs = Intl.getCanonicalLocales(code);
    if (ours.length !== 1 || ours[0] !== theirs[0]) wrong.push(`${code}: ${ours} and not ${theirs}`);
  };
  for (const language of pairs) for (const region of pairs) compare(`${language}-${region}`);
  for (const language of pairs) for (const script of ["LATN", "cyrl", "Hans", "Hant", "arab"]) for (const rest of ["", "-us", "-CN", "-rs"]) compare(`${language}-${script}${rest}`);
  for (const language of pairs) compare(language.toUpperCase());
  takeNoted();
  assert.deepEqual(wrong, []);
  assert.ok(refused < 676 * 676 * 0.08, `${refused} refused`);

  for (const list of [undefined, [], "EN-us", ["en", "EN", "pt-br", "en"], ["zh-hant-tw", "sr-Latn"]]) assert.deepEqual(getCanonicalLocales(list), Intl.getCanonicalLocales(list));
  for (const code of ["iw", "en-UK", "en-u-ca-buddhist", "eng", "en-419", "en_US", "", "i-klingon", "sl-rozaj", "x-own", "en-Qaai", null, 5, ["en", "tl"]]) refusal(() => getCanonicalLocales(code as string));
});

test("structuredClone() copies sets, maps, errors and wrapped values as Chrome does", () => {
  for (const [code, expected] of CLONES) {
    // The other engines get the same questions in text-coding.test.ts.
    const said = new Function("structuredClone", `"use strict"; return ${code}`)(cloned) as unknown;
    assert.deepEqual(JSON.parse(JSON.stringify(said)), expected, code);
  }
});
