import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { compare, decode, diffImage, encode } from "../lib/compare.mjs";
import { save } from "../lib/files.mjs";
import { temporaryFolder } from "./folder.mjs";

const W = 320;
const H = 180;
const paint = (colour, width = W, height = H) => {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data.set([...colour(x, y), 255], (y * width + x) * 4);
  return { width, height, data };
};
// A pale page with a small block of thin strokes, like a line of text.
const page = (x, y) => (x >= 40 && x < 140 && y >= 60 && y < 84 && (x % 7 < 2 || y % 11 < 2) ? [20, 40, 46] : [246, 241, 231]);
const reference = paint(page);
const text = { x: 36, y: 56, width: 108, height: 32 };
const strict = { ssim: 0.98, boxSsim: 0.98 };
const check = (candidate, limits = strict) => compare(reference, candidate, { boxes: { text }, limits });

test("the same picture passes the strictest limits", () => {
  const result = check(paint(page), { ssim: 1, boxSsim: 1, maxDifference: 0 });
  assert.equal(result.pass, true);
  assert.equal(result.frame.ssim, 1);
  assert.equal(result.frame.changedPixels, 0);
});

test("SSIM of two flat pictures equals the formula worked out by hand", () => {
  const c1 = 2.55 ** 2;
  const { frame } = compare(paint(() => [100, 100, 100]), paint(() => [150, 150, 150]));
  assert.ok(Math.abs(frame.ssim - (2 * 100 * 150 + c1) / (100 ** 2 + 150 ** 2 + c1)) < 1e-6);
  assert.equal(frame.maxDifference, 50);
});

test("a blank frame fails even with limits that accept anything", () => {
  for (const colour of [[246, 241, 231], [0, 0, 0], [255, 255, 255]]) {
    const result = check(paint(() => colour), { ssim: 0, boxSsim: 0, maxDifference: 255 });
    assert.equal(result.pass, false);
    assert.match(result.failures.join(), /flat colour/);
  }
});

test("a blank frame in the page colour has a high whole-frame SSIM, and the box shows the loss", () => {
  const result = check(paint(() => [246, 241, 231]));
  assert.ok(result.frame.ssim > 0.9, `${result.frame.ssim}`);
  assert.ok(result.boxes.text.ssim < 0.3, `${result.boxes.text.ssim}`);
});

test("missing text fails when other content keeps the frame from being flat", () => {
  const withMark = (base) => (x, y) => (x > 280 && y > 150 ? [200, 90, 60] : base(x, y));
  const result = compare(paint(withMark(page)), paint(withMark(() => [246, 241, 231])), { boxes: { text }, limits: { ssim: 0.9 } });
  assert.equal(result.frame.candidateBlank, false);
  assert.match(result.failures.join(), /^text: candidate is one flat colour/);
  assert.equal(result.pass, false);
});

test("a frame shifted by one pixel fails", () => {
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0]]) {
    const result = check(paint((x, y) => page(x - dx, y - dy)));
    assert.equal(result.pass, false);
    assert.ok(result.boxes.text.ssim < 0.8, `${result.boxes.text.ssim}`);
  }
});

test("a pure blue error is not hidden by the other channels", () => {
  const result = check(paint((x, y) => [...page(x, y).slice(0, 2), 255 - page(x, y)[2]]));
  assert.equal(result.pass, false);
});

test("one wrong pixel shows in the largest difference", () => {
  const result = check(paint((x, y) => (x === 319 && y === 179 ? [0, 241, 231] : page(x, y))), { maxDifference: 8 });
  assert.equal(result.frame.maxDifference, 246);
  assert.equal(result.frame.changedPixels, 1);
  assert.equal(result.pass, false);
});

test("a difference of one level passes sensible limits and is still counted", () => {
  const result = check(paint((x, y) => page(x, y).map((v) => v - 1)), { ssim: 0.98, boxSsim: 0.98, maxDifference: 1 });
  assert.equal(result.pass, true);
  assert.equal(result.frame.changedShare, 1);
});

test("another size fails", () => {
  assert.match(check(paint(page, W, H - 1)).failures[0], /size is 320x179, expected 320x180/);
});

test("no limits means no verdict", () => {
  assert.equal(compare(reference, paint((x, y) => page(x + 1, y))).pass, null);
});

test("a box outside the picture or under the window size is an error", () => {
  const run = (box) => () => compare(reference, reference, { boxes: { box } });
  assert.throws(run({ x: 300, y: 0, width: 40, height: 40 }), /outside/);
  assert.throws(run({ x: 0, y: 0, width: 10, height: 40 }), /smaller/);
  assert.throws(run({ x: 0.5, y: 0, width: 20, height: 40 }), /whole pixels/);
});

test("the diff image marks changed pixels only, and even a change of one level", () => {
  const changed = paint((x, y) => (x < 10 ? page(x, y).map((v) => v - 1) : page(x, y)));
  const { data } = decode(encode(diffImage(reference, changed)));
  for (let i = 0; i < W * H; i++) {
    const [r, g, b] = data.subarray(i * 4, i * 4 + 3);
    assert.equal(r - g > 50 && g === b, i % W < 10);
  }
});

test("command line: exit codes, frame folders, JSON and diff files", (t) => {
  const dir = temporaryFolder(t);
  const put = (path, picture) => save(join(dir, path), encode(picture));
  for (const f of ["1.png", "2.png"]) for (const side of ["ref", "same", "short", "bad", "extra"]) put(`${side}/${f}`, reference);
  put("bad/2.png", paint((x, y) => page(x - 1, y)));
  put("extra/3.png", reference);
  put("ref3/1.png", reference);
  const run = (...args) => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, "../compare.mjs"), ...args], { cwd: dir, encoding: "utf8" });
    return [r.status, r.stdout + r.stderr];
  };
  const box = ["--box", "text=36,56,108,32", "--min-ssim", "0.98"];
  assert.equal(run("ref", "same", ...box)[0], 0);
  assert.equal(run("ref", "bad", ...box, "--json", "out.json", "--diff", "diff")[0], 1);
  assert.equal(JSON.parse(readFileSync(join(dir, "out.json"))).verdict, "failed");
  assert.equal(decode(readFileSync(join(dir, "diff/2.png"))).width, W);
  assert.match(run("ref", "ref3", ...box)[1], /FAIL 2.png: missing/);
  assert.match(run("ref", "extra", ...box)[1], /FAIL 3.png: not in the reference/);
  assert.equal(run("ref", "extra", ...box)[0], 1);
  assert.equal(run("ref", "same")[0], 3);
  assert.equal(run("ref", "nowhere", ...box)[0], 2);
  assert.equal(run("ref", "same", "--min-ssim", "98")[0], 2);
  assert.equal(run("ref/1.png", "same/1.png", "--max-difference", "0")[0], 0);

  // Boxes from a file are used, and bad ones are refused.
  const boxesFile = (name, value) => writeFileSync(join(dir, name), JSON.stringify(value));
  boxesFile("boxes.json", { text });
  boxesFile("array.json", [text]);
  boxesFile("null.json", null);
  const fromFile = run("ref", "bad", "--boxes", "boxes.json", "--min-box-ssim", "0.98");
  assert.equal(fromFile[0], 1);
  assert.match(fromFile[1], /FAIL 2.png: text: SSIM/);
  for (const file of ["array.json", "null.json"]) {
    assert.deepEqual(run("ref", "same", "--boxes", file, "--min-ssim", "0.98"), [2, "Boxes must be an object of named boxes\n"]);
  }
  const twice = /two boxes named "text"/;
  assert.match(run("ref", "same", ...box, "--box", "text=0,0,20,20")[1], twice);
  assert.match(run("ref", "same", "--boxes", "boxes.json", ...box)[1], twice);

  // Limits reach the library, which refuses bad ones.
  assert.equal(run("ref", "bad", "--min-worst-window", "0.5")[0], 1);
  assert.equal(run("ref", "same", "--min-worst-window", "1")[0], 0);
  assert.match(run("ref", "same", "--min-box-ssim", "0.9")[1], /needs at least one box/);
  for (const bad of ["NaN", "", " ", "Infinity", "1.1", "abc"]) {
    for (const flag of ["--min-ssim", "--min-worst-window"]) assert.equal(run("ref", "same", flag, bad)[0], 2, `${flag} "${bad}"`);
  }
  assert.equal(run("ref", "same", "--max-difference", "256")[0], 2);
  assert.equal(run("ref", "same", "--min-ssin", "0.9")[0], 2);

  // A picture that nothing judged is not counted as passed.
  put("part/1.png", paint((x, y) => page(x - 1, y)));
  const part = run("ref", "part");
  assert.equal(part[0], 1);
  assert.match(part[1], /FAILED: 0 passed, 1 failed, 1 not judged/);
});

const seeThrough = (inside, alpha) => {
  const picture = paint(page);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x, y)) picture.data[(y * W + x) * 4 + 3] = alpha;
  return picture;
};

test("alpha alone counts in SSIM, in the largest difference and in the diff picture", () => {
  const { frame } = compare(reference, seeThrough(() => true, 0));
  assert.ok(frame.ssim < 0.01, `${frame.ssim}`);
  assert.equal(frame.maxDifference, 255);
  assert.equal(frame.changedShare, 1);

  const hole = (x, y) => x >= 200 && x < 220 && y >= 100 && y < 120;
  const { data } = diffImage(reference, seeThrough(hole, 128));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const at = (y * W + x) * 4;
      assert.equal(data[at] - data[at + 1] > 50, hole(x, y), `${x},${y}`);
    }
  }
});

test("the worst window catches a small loss that the whole frame hides", () => {
  // One 14 px piece of the text is gone.
  const missing = paint((x, y) => (x >= 40 && x < 54 ? [246, 241, 231] : page(x, y)));
  const { frame } = compare(reference, missing);
  assert.ok(frame.ssim > 0.98, `${frame.ssim}`);
  assert.ok(frame.worstWindow < 0.1, `${frame.worstWindow}`);
  assert.equal(compare(reference, missing, { limits: { ssim: 0.98 } }).pass, true);
  const strictWindow = compare(reference, missing, { limits: { ssim: 0.98, worstWindow: 0.9 } });
  assert.equal(strictWindow.pass, false);
  assert.match(strictWindow.failures[0], /^frame: worst window/);
  // It holds inside boxes too.
  assert.match(compare(reference, missing, { boxes: { text }, limits: { worstWindow: 0.9 } }).failures[1], /^text: worst window/);
  assert.equal(compare(reference, reference, { boxes: { text }, limits: { worstWindow: 1 } }).pass, true);
});

test("boxes use the frame limit when they have none of their own", () => {
  const missing = paint((x, y) => (x >= 40 && x < 54 ? [246, 241, 231] : page(x, y)));
  const judge = (limits) => compare(reference, missing, { boxes: { text }, limits });
  assert.match(judge({ ssim: 0.98 }).failures.join(), /^text: SSIM .* is below 0.98$/);
  assert.equal(judge({ ssim: 0.98, boxSsim: 0 }).pass, true);
});

test("a limit that is misspelled, not a number or out of range is an error, never a pass", () => {
  const shifted = paint((x, y) => page(x - 1, y));
  const run = (options) => () => compare(reference, shifted, options);
  for (const name of ["minSsim", "maxDiff", "SSIM", "toString"]) assert.throws(run({ limits: { [name]: 0.99 } }), /Unknown limit/, name);
  for (const name of ["ssim", "boxSsim", "worstWindow", "maxDifference"]) {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY, -0.001, 255.001, "0.9", true, [0.9]]) {
      assert.throws(run({ boxes: { text }, limits: { [name]: value } }), /must be a number from 0/, `${name}: ${value}`);
    }
  }
  for (const name of ["ssim", "boxSsim", "worstWindow"]) assert.throws(run({ boxes: { text }, limits: { [name]: 1.001 } }), /from 0 to 1,/);
  for (const value of [0.5, 1.5, 254.9]) assert.throws(run({ limits: { maxDifference: value } }), /must be a whole number/);
  assert.throws(run({ limits: { boxSsim: 0.99 } }), /needs at least one box/);
  assert.throws(run({ limits: null }), /Limits must be an object/);
  assert.throws(run({ limits: [0.99] }), /Limits must be an object/);
  assert.throws(run({ boxes: [text], limits: { ssim: 0.9 } }), /Boxes must be an object/);
  assert.throws(run({ limit: { ssim: 0.99 } }), /Unknown option "limit"/);
  // The check comes first, so a wrong size does not hide it.
  assert.throws(() => compare(reference, paint(page, W, H - 1), { limits: { minSsim: 0.99 } }), /Unknown limit/);
});
