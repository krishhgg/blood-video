import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { encode } from "../reference/lib/compare.mjs";
import { compareFrames, flatDifference, judge } from "./compare-frames.mjs";

const SIZE = { width: 96, height: 64 };
const picture = (colour) => {
  const data = Buffer.alloc(SIZE.width * SIZE.height * 4);
  for (let y = 0; y < SIZE.height; y++) for (let x = 0; x < SIZE.width; x++) data.set([...colour(x, y), 255], (y * SIZE.width + x) * 4);
  return { ...SIZE, data };
};
// Bars of 3 px as text, on one colour.
const inText = (x, y) => x >= 10 && x < 40 && y >= 10 && y < 30;
const card = picture((x, y) => (inText(x, y) && x % 6 < 3 ? [240, 230, 210] : [20, 50, 60]));
const BOXES = { title: { x: 8, y: 8, width: 36, height: 26 } };

test("the same picture passes", () => {
  assert.deepEqual(judge(card, card, BOXES), { failures: [], ssim: 1, text: 1, flat: 0 });
});

test("a flat area may be 2 steps off and not 3", () => {
  const off = (by) => picture((x, y) => (inText(x, y) && x % 6 < 3 ? [240, 230, 210] : [20, 50, 60 + by]));
  assert.deepEqual(judge(card, off(2), BOXES).failures, []);
  assert.deepEqual(judge(card, off(3), BOXES).failures, ["flat: channel difference 3 is above 2"]);
});

test("an area is flat from 5 by 5 pixels on, in both pictures", () => {
  const patch = (width, height, colour) => picture((x, y) => (x >= 50 && x < 50 + width && y >= 20 && y < 20 + height ? colour : [(x * 7 + y * 13) % 256, 0, 0]));
  const difference = (w, h) => flatDifference(patch(w, h, [0, 0, 0]), patch(w, h, [0, 90, 0]));
  assert.deepEqual([difference(5, 5), difference(4, 5), difference(5, 4)], [90, 0, 0]);
  assert.equal(flatDifference(patch(5, 5, [0, 0, 0]), patch(0, 0, [0, 0, 0])), 0);
});

test("missing or moved text fails in its box", () => {
  const moved = picture((x, y) => (inText(x, y) && (x + 2) % 6 < 3 ? [240, 230, 210] : [20, 50, 60]));
  const missing = picture(() => [20, 50, 60]);
  for (const wrong of [moved, missing]) assert.ok(judge(card, wrong, BOXES).failures.some((f) => f.startsWith("title: SSIM")));
});

test("folders are compared frame by frame, and none may be missing", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "compare-frames-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const [reference, ours] = ["reference", "ours"].map((name) => join(folder, name));
  for (const path of [reference, ours]) mkdirSync(path);
  const black = picture(() => [0, 0, 0]);
  for (let i = 0; i < 6; i++) writeFileSync(join(reference, `frame-00${i}.png`), encode(card));
  for (let i = 0; i < 5; i++) writeFileSync(join(ours, `00000${i}.png`), encode(i === 3 ? black : card));

  const crops = { ...BOXES, picture: { x: 0, y: 0, ...SIZE } };
  assert.deepEqual(await compareFrames(reference, ours, crops), ["there are 5 frames, not 6 from 000000.png on"]);
  writeFileSync(join(ours, "000005.png"), encode(card));
  const problems = await compareFrames(reference, ours, crops);
  assert.ok(problems.length > 0 && problems.every((p) => p.startsWith("frame 3: ")), problems.join("\n"));
});
