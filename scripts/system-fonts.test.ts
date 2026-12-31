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
    "usual, names: 989 right, 13 no claim",
    "usual, characters: 2242 right, 30 no claim",
    "odd weights, names: 3 no claim, 319 right",
    "odd weights, characters: 646 right, 18 no claim",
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

test("the rules make no claim where a word has a font of its own that we do not know", async () => {
  const { choose, UNSURE } = (await import(join(testdata, "rules.mjs"))) as { choose: Function; UNSURE: symbol };
  const fonts = ["DejaVu Sans", "Comic Sans MS"].map((family, index) => ({ families: [family], name: family, file: "a.ttc", index, weight: 80, slant: 0, color: false, format: "TrueType" }));
  // fontconfig always has an answer, if there is any font.
  const answer = (family: string, project = {}, all = fonts) =>
    choose({ family, weight: 400, style: "normal", text: "a" }, project, { match: () => all[0] ?? null, sorted: all, emoji: [], fonts: all }, () => true);
  for (const family of ["cursive", "Cursive", "'cursive'", "fantasy", "'Fantasy'", "math", "Menlo, cursive, sans-serif", "Sans-Serif", "'System-UI'"]) assert.equal(answer(family), UNSURE, family);
  // A font before the word has the letter.
  for (const family of ["DejaVu Sans, cursive", "sans-serif", "'sans-serif'", "'Sans-Serif'", "SERIF", "System-UI", "'system-ui'", "ui-monospace"]) assert.equal(answer(family), fonts[0], family);
  assert.equal(answer("Pacifico, cursive", { pacifico: fonts[1] }), fonts[1]);
  assert.equal(answer("'cursive'", { cursive: fonts[1] }), fonts[1]);
  assert.equal(answer("cursive", {}, []), null);
});
