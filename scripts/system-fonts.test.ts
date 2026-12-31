import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { test } from "node:test";

const testdata = resolve(import.meta.dirname, "../pkg/sysfont/testdata");
const recording = join(testdata, "reference.json");
const check = (file: string) => spawnSync(process.execPath, [join(testdata, "check_choices.mjs"), file], { encoding: "utf8" });

test("the rules for fonts of the computer agree with the recording of the reference machine", () => {
  const { status, stdout, stderr } = check(recording);
  assert.equal(status, 0, stdout + stderr);
  const counts = stdout.trim().split("\n").map((line) => line.slice(line.indexOf(" | ") + 3));
  assert.deepEqual(counts, [
    "usual, names: 1002 right",
    "usual, characters: 2263 right, 9 no claim",
    "odd weights, names: 322 right",
    "odd weights, characters: 661 right, 3 no claim",
  ]);
});

test("another choice by the browser is reported", () => {
  const folder = mkdtempSync(join(tmpdir(), "system-fonts-"));
  try {
    const changed = join(folder, "changed.json");
    const data = JSON.parse(readFileSync(recording, "utf8"));
    const row = data.choices.find((q: { family: string; text: string }) => q.family === "sans-serif" && q.text === "Hamburg");
    row.chosen[0].name = "DejaVuSans";
    writeFileSync(changed, JSON.stringify(data));
    const { status, stdout } = check(changed);
    assert.equal(status, 1);
    assert.match(stdout, /^WRONG \| sans-serif \| .*Chromium DejaVuSans \| rules LiberationSans/m);
  } finally {
    rmSync(folder, { recursive: true });
  }
});

test("the rules for U+FE0F and U+FE0E agree with their recording", () => {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(testdata, "check_selectors.mjs"), join(testdata, "selectors.json")], { encoding: "utf8" });
  assert.equal(status, 0, stdout + stderr);
  assert.match(stdout, / \| 8496 right, 144 no claim, 0 wrong\n$/);
});
