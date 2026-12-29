import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { differences, hashList, save, toJson } from "../lib/files.mjs";

const folder = (files) => {
  const dir = mkdtempSync(join(tmpdir(), "reference-"));
  for (const [name, text] of Object.entries(files)) save(join(dir, name), text);
  return dir;
};

test("toJson keeps every value", () => {
  const value = { a: [1, 0.1, null, "x\n"], b: { c: [], d: {} }, e: [{ f: true }], long: Array(200).fill(1.5) };
  assert.deepEqual(JSON.parse(toJson(value)), value);
});

test("differences reports changed, missing and extra files", () => {
  const left = folder({ same: "1", changed: "1", "sub/gone": "1" });
  const right = folder({ same: "1", changed: "2", extra: "1" });
  assert.deepEqual(differences(left, left), []);
  assert.deepEqual(differences(left, right), ["changed: different bytes", "extra: only on the right", "sub/gone: only on the left"]);
});

test("differences refuses an empty folder", () => {
  assert.throws(() => differences(folder({ a: "1" }), folder({})), /Nothing to compare/);
});

test("hashList uses the sha256sum format", () => {
  assert.equal(hashList(folder({ a: "abc" }), ["a"]), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  a\n");
});
