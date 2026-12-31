// Records whether a layer beside a clip, seen through a transform, counts as drawn in this clip.
//
//   node pkg/draw/testdata/capture_clip_boxes.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. A card with `overflow: hidden` stands on
// a scaled stage. A white layer moves in it, and after it comes a cover with `overflow: hidden` and the size of the
// card. If the layer counts, the clips of card and cover do not become one, and the sides of the card look different.
// Writes clip-boxes.tsv, one line for each case:
//   kind, scale of the stage, width and height of the card, the layer in its own space (left, top, width, height),
//   its transforms from the outside in, and 1 if the layer counts, else 0.
//
// The frames come from 1,600 animations of 20 to 40 frames: a layer slides in from one side, alone or with a turn, a
// growth or a skew. Half of the layers have whole places and sizes, the others steps of 1/64 px. Kept are all frames in
// which it matters whether the box of the clip goes outwards to whole numbers ("animation"), 120 frames in which the
// layer lies outside either way ("outside"), as close to the card as they come, and 60 in which it lies inside.
// "single" and "nested" are transforms one by one, with a layer 1/8 px before and after the place that decides.
//
// "digits" asks about the last digits. A side of the clip lies exactly on a whole number inside of the transform, by the decimals of the page, and the
// layer begins or ends there. With the nearest `f32` of these decimals, which a display list has, the side is a little beyond that number: 27 / 0.9 is
// 30.0000008. Three cases are fixed, and 60 have scales from 0.3 to 1.5 and whole and half places by chance, 30 at the right side and 30 at the left.
// "digits in" has the same pages with the layer moved into the clip by 1 unit, and shows that an answer can be seen on each page.
// Expected, written before the recording: no layer of "digits" counts, and every one of "digits in" does.
// That was missed: 5 of "digits" count, all at the left side. One of "digits in" shows nothing, so its partner (scale 0.9, right side at 40) proves
// nothing. Of the other 62, 57 are as with the doubt of `doubt_inside`, and 5 as with plain floor and ceil.
// "beyond" has 24 clips that really end beyond a whole number, by 1e-8 to 1e-3. Nothing was expected of these, and we differ in 4.
//
// The stored file is from Linux x86-64.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const SIZE = 200;
let seed = 11;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

const times = ([a, b, c, d, e, f], [A, B, C, D, E, F]) => [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
// The upright box around a box, seen from inside of a transform. A box is [left, top, right, bottom].
const inside = ([x0, y0, x1, y1], [a, b, c, d, e, f]) => {
  const det = a * d - b * c, all = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([x, y]) => [(d * (x - e) - c * (y - f)) / det, (a * (y - f) - b * (x - e)) / det]);
  return [0, 1].map((k) => Math.min(...all.map((p) => p[k]))).concat([0, 1].map((k) => Math.max(...all.map((p) => p[k]))));
};
// How far the sides of a box seen from inside can be off, as `doubt_inside` in layer.blood has it: 2^-24 of each number, taken back through the transform.
const doubt = (outer, [a, b, c, d, e, f], box) => {
  const size = (l, k) => Math.max(Math.abs(l[k]), Math.abs(l[k + 2])), det = Math.abs(a * d - b * c), [A, B, C, D] = [a, b, c, d].map(Math.abs);
  const across = A * size(box, 0) + C * size(box, 1) + Math.abs(e) + size(outer, 0), down = B * size(box, 0) + D * size(box, 1) + Math.abs(f) + size(outer, 1);
  return [(D * across + C * down) / det, (B * across + A * down) / det].map((v) => v / 2 ** 24);
};
const wholeInside = (outer, m) => {
  const box = inside(outer, m), near = doubt(outer, m, box);
  if (!(box[0] < box[2] && box[1] < box[3])) return [0, 0, 0, 0];
  const low = [0, 1].map((k) => Math.floor(box[k] + near[k])), high = [0, 1].map((k) => Math.ceil(box[k + 2] - near[k])), good = [0, 1].map((k) => near[k] < 0.5 && low[k] < high[k]);
  return box.map((v, i) => (good[i % 2] ? (i < 2 ? low[i] : high[i - 2]) : i < 2 ? Math.floor(v) : Math.ceil(v)));
};
const beside = (box, [x, y, w, h]) => Math.max(box[0] - (x + w), x - box[2], box[1] - (y + h), y - box[3]);

const cases = [], frames = [], near = [], within = [];
for (let n = 0; n < 1600; n++) {
  const kind = n % 4, stage = +(0.8 + random() * 0.5).toFixed(3), w = 60 + Math.floor(random() * 40), h = 40 + Math.floor(random() * 40);
  const [dx, dy] = [[w, 0], [-w, 0], [0, h], [0, -h]][Math.floor(random() * 4)], count = 20 + Math.floor(random() * 20);
  const angle = ((random() < 0.5 ? -1 : 1) * (2 + random() * 10) * Math.PI) / 180, far = 1 + random() * 0.5, step = n % 8 < 4 ? 1 : 64;
  const layer = [w * random() * 0.3, h * random() * 0.3, w * (0.4 + random() * 0.3), h * (0.4 + random() * 0.3)].map((v) => Math.floor(v * step) / step);
  for (let i = 0; i <= count; i++) {
    const u = (1 - i / count) ** 3, t = angle * u, q = [[1, 0, 0, 1], [Math.cos(t), Math.sin(t), -Math.sin(t), Math.cos(t)], [1 - 0.3 * u, 0, 0, 1 - 0.3 * u], [1, 0, Math.tan(t), 1]][kind];
    // Around the middle of the card.
    const m = times(times([1, 0, 0, 1, w / 2 + dx * u * far, h / 2 + dy * u * far], [...q, 0, 0]), [1, 0, 0, 1, -w / 2, -h / 2]).map((v) => +v.toFixed(5));
    const box = inside([0, 0, w, h], m), [exact, whole] = [beside(box, layer), beside(wholeInside([0, 0, w, h], m), layer)];
    const one = ["", stage, w, h, layer, [m]];
    if (exact >= 0 !== whole >= 0) frames.push(one);
    else if (whole >= 0) near.push([whole, one]);
    else if (n % 25 === 0 && i % 9 === 0) within.push(one);
  }
}
const first = (list, count, name) => { for (const one of list.slice(0, count)) cases.push([name, ...one.slice(1)]); };
first(frames, 200, "animation");
near.sort((a, b) => a[0] - b[0]);
first(near.map((p) => p[1]), 120, "outside");
first(within, 60, "inside");

const turn = (deg, x, y = x) => { const a = (deg * Math.PI) / 180; return [x * Math.cos(a), x * Math.sin(a), -y * Math.sin(a), y * Math.cos(a)]; }, skew = Math.tan((5 * Math.PI) / 180);
const SINGLE = [[1, 0, 0, 1], [1.1, 0, 0, 1.1], [1.1, 0, 0, 1.3], [3, 0, 0, 3], [0.7, 0, 0, 0.7], [-1, 0, 0, 1], turn(3, 1), turn(30, 1), turn(90, 1), turn(180, 1), turn(3, 1.2), turn(30, 0.7), turn(-12, 1.4, 0.8), [1, 0, skew, 1], [1, skew, 0, 1], [1.2, 0, 1.2 * skew, 1.2]];
const NESTED = [[[1, 0.4], [1, 0.7]], [[1, 0.7], [1, 0.4]], [[1, 0.4], [1, 0.4], [1, 0.4]], [[1.1, 0.4], [1, 0.7]], [[1, 0.4], [1.3, 0.9]], [[1, 5.5], [1, 0.2]], [[1, -0.4], [1, -0.4]], [[0.8, 0.3], [1.2, 0.6]]];
const lists = [...SINGLE.map((m) => ["single", [[...m, 0.4, 0.3]]]), ...NESTED.map((l) => ["nested", l.map(([s, e]) => [s, 0, 0, s, e, 0.3])])];
for (const [name, list] of lists) {
  const box = list.map((m) => m.map((v) => +v.toFixed(5))).reduce((b, m) => wholeInside(b, m), [0, 0, 60, 60]), middle = (box[1] + box[3]) / 2;
  for (const by of [-0.125, 0.125]) {
    // A layer of 1 by 1 px that begins at the right end, and one that ends at the left end.
    cases.push([name, 1.05, 60, 60, [box[2] + by, Math.round(middle * 64) / 64, 1, 1], list.map((m) => m.map((v) => +v.toFixed(5)))]);
    cases.push([name, 1.05, 60, 60, [box[0] - 1 + by, Math.round(middle * 64) / 64, 1, 1], list.map((m) => m.map((v) => +v.toFixed(5)))]);
  }
}

// The card lies at 7,9 on its stage, and a list has the numbers of the stage.
const F = Math.fround, digits = [["digits", 1.05, 20, 40, [30, 1, 1, 1], [[0.9, 0, 0, 0.9, -7, 0]]], ["digits", 1.05, 20, 40, [34, 1, 1, 1], [[0.3, 0, 0, 0.3, -3.5 - 7, 0]]],
  ["digits", 1.05, 20, 40, [50014, 10, 1, 10], [[50000, 0, 0, 1, -49986 - 10.5, 0], [0.00002, 0, 0, 1, 0.99972, 0]]]];
for (const side of ["right", "left"]) for (let n = 0; n < 30; ) {
  const s = Math.round((0.3 + random() * 1.2) * 100) / 100, w = 20 + Math.floor(random() * 60), far = Math.floor(random() * 80 - 60) / 2, end = side === "right" ? w - far : -far, whole = Math.round(end / s);
  // Exactly whole by the decimals, and beyond it with the numbers of a list.
  if (s === 1 || Math.round(end * 100) !== whole * Math.round(s * 100)) continue;
  const listed = (F(7 + (side === "right" ? w : 0)) - F(far + 7)) / F(s);
  if (!(side === "right" ? listed > whole : listed < whole)) continue;
  digits.push(["digits", 1.05, w, 40, [side === "right" ? whole : whole - 1, 5, 1, 1], [[s, 0, 0, s, far, 0]]]); n++;
}
cases.push(...digits);
digits.forEach((one, i) => { const left = i === 1 || i > 32; cases.push(["digits in", ...one.slice(1, 4), [one[4][0] + (left ? 1 : -1), ...one[4].slice(1)], one[5]]); });
for (let k = 0; k < 24; k++) {
  const by = [1e-8, 1e-7, 1e-6, 1e-5, 1e-4, 1e-3][k % 6], left = k >= 12, s = k % 12 < 6 ? 1.25 : 0.5;
  cases.push(["beyond", 1.05, 20, 40, [left ? -9 : 24, 5, 1, 1], [[s, 0, 0, s, left ? 8 * s + by * s : 20 - 24 * s - by * s, 0]]]);
}

const at = (x, y, w, h) => `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;`;
const page = ([, stage, w, h, layer, moves], shown) => {
  let inner = shown ? `<div style="${at(...layer)}background:#fff"></div>` : "";
  for (const m of [...moves].reverse()) inner = `<div style="${at(0, 0, w, h)}transform-origin:0 0;transform:matrix(${m.join(",")})">${inner}</div>`;
  return `<!doctype html><style>body{margin:0;background:#fff}</style><div style="${at(20, 20, 140, 120)}transform:scale(${stage});transform-origin:0 0"><div style="${at(7, 9, w, h)}overflow:hidden">${inner}<div style="${at(0, 0, w, h)}overflow:hidden"><div style="${at(0, 0, SIZE, SIZE)}background:#000"></div></div></div></div>`;
};
const browser = await chromium.launch({ headless: true, args: FLAGS });
const found = [];
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const tab = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  const draw = async (one, shown) => { await tab.setContent(page(one, shown)); return PNG.sync.read(await tab.screenshot()).data; };
  for (let i = k; i < cases.length; i += 4) found[i] = (await draw(cases[i], true)).equals(await draw(cases[i], false)) ? 0 : 1;
}));
writeFileSync(process.env.OUT ?? "pkg/draw/testdata/clip-boxes.tsv", cases.map(([name, stage, w, h, layer, moves], i) => [name, stage, w, h, layer.join(" "), moves.map((m) => m.join(" ")).join(";"), found[i]].join("\t")).join("\n") + "\n");
const count = {};
cases.forEach(([name], i) => { (count[name] ??= [0, 0])[found[i]]++; });
console.log(browser.version(), process.platform, process.arch, "does not count, counts:", JSON.stringify(count));
await browser.close();
