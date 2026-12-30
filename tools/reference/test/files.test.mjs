import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { differences, hashList, hashListProblems, listFiles, outputFolder, save, toJson } from "../lib/files.mjs";
import { temporaryFolder } from "./folder.mjs";

const folder = (t, files) => {
  const dir = temporaryFolder(t);
  for (const [name, text] of Object.entries(files)) save(join(dir, name), text);
  return dir;
};

test("toJson keeps every value", () => {
  const value = { a: [1, 0.1, null, "x\n"], b: { c: [], d: {} }, e: [{ f: true }], long: Array(200).fill(1.5) };
  assert.deepEqual(JSON.parse(toJson(value)), value);
});

test("differences reports changed, missing and extra files", (t) => {
  const left = folder(t, { same: "1", changed: "1", "sub/gone": "1" });
  const right = folder(t, { same: "1", changed: "2", extra: "1" });
  assert.deepEqual(differences(left, left), []);
  assert.deepEqual(differences(left, right), ["changed: different bytes", "extra: only on the right", "sub/gone: only on the left"]);
});

test("differences refuses an empty folder", (t) => {
  assert.throws(() => differences(folder(t, { a: "1" }), folder(t, {})), /Nothing to compare/);
});

test("hashList uses the sha256sum format", (t) => {
  assert.equal(hashList(folder(t, { a: "abc" }), ["a"]), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad  a\n");
});

test("hashListProblems notices every kind of damage", (t) => {
  const damaged = (damage) => {
    const dir = folder(t, { a: "1", "sub/b": "2" });
    save(join(dir, "SHA256SUMS"), hashList(dir, listFiles(dir)));
    damage?.(dir);
    return hashListProblems(dir);
  };
  const sums = (text) => (dir) => writeFileSync(join(dir, "SHA256SUMS"), text);
  assert.deepEqual(damaged(), []);
  assert.deepEqual(damaged((dir) => writeFileSync(join(dir, "a"), "x")), ["a: hash does not match"]);
  assert.deepEqual(damaged((dir) => writeFileSync(join(dir, "c"), "x")), ["c: not listed"]);
  assert.deepEqual(damaged((dir) => rmSync(join(dir, "a"))), ["a: listed but missing"]);
  assert.deepEqual(damaged(sums(`${"0".repeat(64)}  corrupted.png\n`)), ["a: not listed", "corrupted.png: listed but missing", "sub/b: not listed"]);
  const gone = folder(t, { a: "1", b: "2" });
  save(join(gone, "SHA256SUMS"), hashList(gone, ["a", "b"]));
  for (const file of ["a", "b"]) rmSync(join(gone, file));
  assert.deepEqual(hashListProblems(gone, (file) => file === "a"), ["b: listed but missing"]);
  assert.match(damaged(sums("garbage\n"))[0], /cannot read the line/);
  const twice = (dir) => writeFileSync(join(dir, "SHA256SUMS"), hashList(dir, ["a", "a", "sub/b"]));
  assert.deepEqual(damaged(twice), ["SHA256SUMS: a is listed twice"]);
  assert.match(damaged(sums(""))[0], /lists no files/);
});

test("outputFolder takes a new or an empty folder, and finds a free one when none is given", (t) => {
  const dir = folder(t, { "full/a": "1", file: "1", "usual/a": "1", "usual-2/a": "1" });
  mkdirSync(join(dir, "empty"));
  assert.equal(outputFolder(join(dir, "new"), "x"), join(dir, "new"));
  assert.equal(outputFolder(join(dir, "empty"), "x"), join(dir, "empty"));
  for (const name of ["full", "file", ".", "full/../full"]) assert.throws(() => outputFolder(join(dir, name), "x"), /not an empty folder/, name);
  assert.equal(outputFolder(undefined, join(dir, "usual")), join(dir, "usual-3"));
  assert.equal(outputFolder(undefined, join(dir, "other")), join(dir, "other"));
});

test("no script touches a folder that has something in it", (t) => {
  const scripts = readdirSync(join(import.meta.dirname, "..")).filter((name) => /^(capture|verify)-.*\.mjs$/.test(name));
  assert.ok(scripts.length >= 6);
  for (const script of scripts) {
    // The names that the scripts themselves use, too.
    const dir = folder(t, { "notes.txt": "keep", "run-1/a": "keep", SHA256SUMS: "keep" });
    const { status, stderr } = spawnSync(process.execPath, [join(import.meta.dirname, "..", script), "--out", "."], { cwd: dir, encoding: "utf8" });
    assert.equal(status, 1, script);
    assert.match(stderr, /already exists and is not an empty folder/, script);
    assert.deepEqual(listFiles(dir), ["SHA256SUMS", "notes.txt", "run-1/a"]);
    for (const file of listFiles(dir)) assert.equal(readFileSync(join(dir, file), "utf8"), "keep");
  }
});
