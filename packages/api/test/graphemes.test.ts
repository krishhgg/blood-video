// The characters of a text, against what Chrome said. fixtures/graphemes has the cases and the script that asked it.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
// Puts our Intl in place of that of Node.
import "../src/setup.ts";
import { refusalOf, takeNoted } from "../src/problem.ts";
// @ts-expect-error A plain script, because record.mjs gives it to Chrome too.
import * as cases from "./fixtures/graphemes/cases.mjs";

type Boundaries = (text: string) => number[];
interface Cases {
  EXPECTED: string[][];
  BLOCK: number;
  BLOCKS: number[];
  RANDOM: string[];
  KEPT: string[];
  around(c: string): string;
  look(block: number, boundaries: Boundaries, isRefused: (c: string) => boolean): [left: number, hash: string];
}
const { EXPECTED, BLOCK, BLOCKS, RANDOM, KEPT, look } = cases as Cases;
const read = (name: string) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8")) as { expected: string[]; languages: Record<string, boolean>; blocks: string[]; random: string[] };
const [seen, kept] = [read("observed-graphemes.json"), read("observed-graphemes-kept.json")];
const segmenter = new Intl.Segmenter();
const boundaries: Boundaries = (text) => Array.from(segmenter.segment(text), ({ index }) => index);
const isRefused = (c: string) => {
  try {
    segmenter.segment(c);
    return false;
  } catch (error) {
    assert.equal(refusalOf(error)?.code, "BV3007");
    return true;
  }
};

test("what was written down is what Chrome says, and what we say", () => {
  assert.deepEqual(EXPECTED.map((parts) => Array.from(segmenter.segment(parts.join("")), ({ segment }) => segment)), EXPECTED);
  assert.deepEqual(EXPECTED.map((parts) => boundaries(parts.join("")).join(" ")), seen.expected);
});
test("every character next to every kind of character", () => {
  const newer: number[] = [];
  const wrong: unknown[] = [];
  for (const [at, block] of BLOCKS.entries()) {
    const ours = look(block, boundaries, isRefused).join(" ");
    if (ours === seen.blocks[at]) continue;
    // A Node with an older Unicode version knows fewer characters, so it refuses more. Then the block says nothing about our rules.
    if (Number(ours.split(" ")[0]) > Number(seen.blocks[at]!.split(" ")[0])) newer.push(block);
    else wrong.push([(block * BLOCK).toString(16), ours, seen.blocks[at]]);
  }
  takeNoted();
  assert.deepEqual(wrong, []);
  assert.ok(BLOCKS.length > 500 && newer.length < 40, `${newer.length} blocks have characters that this Node does not know`);
});
test("6000 random texts, and 6000 that were made after the code was finished", () => {
  const results = [...seen.random, ...kept.random];
  const texts = [...RANDOM, ...KEPT];
  assert.equal(results.length, 12000);
  assert.deepEqual(texts.filter((text, at) => boundaries(text).join(" ") !== results[at]), []);
});
test("the language decides nothing in Chrome, so there is no warning here", () => {
  assert.ok(Object.values(seen.languages).every(Boolean));
  for (const language of [undefined, "de", "und", ["ja", "en"]]) assert.equal([...new Intl.Segmenter(language).segment("né")].length, 2);
  assert.deepEqual(takeNoted(), []);
});
test("the parts of a text", () => {
  const text = "a\u{1f1e9}\u{1f1ea}b";
  const found = new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text);
  const flag = { segment: "\u{1f1e9}\u{1f1ea}", index: 1, input: text };
  assert.deepEqual([...found], [{ segment: "a", index: 0, input: text }, flag, { segment: "b", index: 5, input: text }]);
  assert.equal([...found].length, 3);
  assert.deepEqual([found.containing(1), found.containing(4.9), found.containing(0)?.segment, found.containing()?.segment, found.containing(5)?.segment], [flag, flag, "a", "a", "b"]);
  assert.deepEqual([found.containing(6), found.containing(-1)], [undefined, undefined]);
  assert.deepEqual([...segmenter.segment("")], []);
  assert.deepEqual([...segmenter.segment(12 as never)].map(({ segment }) => segment), ["1", "2"]);
});
test("what is not supported is named, and wrong values are errors as in a browser", () => {
  const refused: [run: () => unknown, feature: string][] = [
    [() => new Intl.Segmenter("en", { granularity: "word" }).segment("a"), 'Intl.Segmenter().segment() with the granularity "word"'], [() => new Intl.Segmenter("en", { granularity: "sentence" }).segment("a"), 'Intl.Segmenter().segment() with the granularity "sentence"'],
    [() => segmenter.segment("a \u0995"), "Intl.Segmenter().segment() of a text with U+0995"], [() => segmenter.segment("\u0b95\u0bbf"), "Intl.Segmenter().segment() of a text with U+0BBF"],
    [() => new Intl.Segmenter("en-u-ca-buddhist"), 'Intl.Segmenter() for "en-u-ca-buddhist"'],
    [() => segmenter.resolvedOptions(), "Intl.Segmenter().resolvedOptions"], [() => Intl.Segmenter.supportedLocalesOf("en"), "Intl.Segmenter.supportedLocalesOf"],
  ];
  for (const [run, feature] of refused) assert.throws(run, (error: Error) => refusalOf(error)?.code === "BV3007" && refusalOf(error)?.feature === feature);
  takeNoted();
  assert.throws(() => new Intl.Segmenter("en", { granularity: "line" as never }), RangeError);
  assert.throws(() => new Intl.Segmenter("en", null as never), TypeError);
  assert.throws(() => (Intl.Segmenter as unknown as () => void)(), TypeError);
  assert.equal(typeof Intl.Segmenter, "function");
});
