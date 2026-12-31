// random() with a seed. The expected values come from the examples of the standard and from another SHA-256, that of Node.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { problemsWhileLoading } from "../src/environment.ts";
import { random, sha256 } from "../src/random.ts";

const hex = (text: string) => sha256(text).map((part) => (part >>> 0).toString(16).padStart(8, "0")).join("");
const nodes = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

test("the examples of FIPS 180-4", () => {
  // https://csrc.nist.gov/projects/cryptographic-standards-and-guidelines/example-values, SHA-256.
  assert.equal(hex("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  assert.equal(hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"), "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
});

test("the same hash as Node's for every length around a block, and for all kinds of letters", () => {
  for (let length = 0; length < 200; length++) assert.equal(hex("x".repeat(length)), nodes("x".repeat(length)), `${length}`);
  for (const text of ["é", "中文", "👩‍🚀 star", "\ud800", "a\udc00b", "\0", "\u07ff\u0800\uffff\u{10ffff}"]) assert.equal(hex(text), nodes(text), JSON.stringify(text));
});

test("a long seed gives its own number, and only its beginning is in the warning", () => {
  const long = "x".repeat(5000);
  for (const seed of [long, `${long}y`, long]) assert.equal(random(seed), Number(BigInt(`0x${nodes(`s:${seed}`)}`) >> 203n) / 2 ** 53);
});

test("a seed gives the first 53 bits of its hash", () => {
  for (const seed of ["", "a", "1", 1, 0, -0, -7.5, 1e21, NaN, Infinity, "star-12", ...Array.from({ length: 500 }, (_, index) => index)]) {
    const value = random(seed);
    assert.equal(value, Number(BigInt(`0x${nodes(`${typeof seed === "string" ? "s" : "n"}:${String(seed)}`)}`) >> 203n) / 2 ** 53, String(seed));
    assert.ok(value >= 0 && value < 1);
  }
  assert.notEqual(random(1), random("1"));
});

test("the values stay the same when more seeds are used than are kept", () => {
  const before = random("kept");
  for (let index = 0; index < 12_000; index++) random(`other ${index}`);
  assert.equal(random("kept"), before);
});

test("a seed of another type is an error, and all calls together give one warning", () => {
  for (const seed of [undefined, true, {}, 1n]) assert.throws(() => random(seed as never), /random\(\) needs a number or a text as its seed/);
  const found = problemsWhileLoading().filter(({ code }) => code === "BV3017");
  assert.deepEqual(found.map(({ severity, feature, source }) => [severity, feature, source]), [["warning", "random()", null]]);
  assert.match(found[0]!.message, /with the seed "x{200}" and 4800 characters more$/, "the first call of this file");
});
