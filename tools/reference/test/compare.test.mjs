import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { compare, decode, diffImage, encode } from "../lib/compare.mjs";
import { save } from "../lib/files.mjs";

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

test("command line: exit codes, frame folders, JSON and diff files", () => {
  const dir = mkdtempSync(join(tmpdir(), "compare-"));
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
});
