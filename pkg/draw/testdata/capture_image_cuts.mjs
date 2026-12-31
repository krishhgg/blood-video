// Records which source pixels Chromium cuts out of an image with `object-fit: cover`.
//
//   node pkg/draw/testdata/capture_image_cuts.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes image-cuts.tsv with 260 small boxes,
// each with an image of noise that is larger than its box and cut in one direction. In exact arithmetic most of these cuts
// end on a whole source pixel, or very close to it, so the last digit of an `f32` decides whether one more source pixel
// belongs to the cut. That changes how the smaller copy is made, and with it every pixel. In 240 cases two ways to compute
// the end differ, and 20 are controls in which all agree. A line has the size of the image, x or y for the direction of the
// cut, the box in the page, the part of the image that our list has for it, the place where that goes, and one row or column
// of pixels through the middle of the box, as hexadecimal colours.
//
// With OUT=folder it also saves each whole picture there. The stored file is from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const f = Math.fround, OUT = process.env.OUT;

let state = 6363;
const next = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>>= 0); };
const below = (n) => next() % n;

// The noise of an image starts from its width, so that a test can make it again.
const sizes = [[230, 150], [170, 110], [260, 140], [130, 90], [300, 170], [210, 160]];
const source = {};
for (const [width, height] of sizes) {
  const kept = state, png = new PNG({ width, height });
  state = width;
  for (let i = 0; i < width * height * 4; i++) png.data[i] = i % 4 === 3 ? 255 : next() >>> 24;
  source[width] = `data:image/png;base64,${PNG.sync.write(png, { colorType: 2 }).toString("base64")}`;
  if (OUT) { mkdirSync(OUT, { recursive: true }); writeFileSync(`${OUT}/noise-${width}.png`, PNG.sync.write(png, { colorType: 2 })); }
  state = kept;
}

// All in 1/64 px, as layout has them. One direction: the whole image from `start`, `long`, seen in the box from `at`, `room`.
const snap = (v) => Math.floor(v / 64 + 0.5);
const along = (long, at, room, side) => {
  const start = at + Math.trunc((room - long) / 2);
  const [a, e] = [snap(start), snap(start + long)], l = Math.max(a, snap(at)), r = Math.min(e, snap(at + room)), n = e - a;
  const scale = f(side / n), x = f((l - a) * scale), last = f((r - a) * scale), whole = l === a && r === e;
  const [old, seen] = whole ? [side, side] : [f(last - x), f((r - l) * scale)];
  const ends = [Math.ceil(x + old), Math.ceil(f(x + old)), Math.ceil(((r - a) * side) / n), Math.ceil(f(x + seen))].map((v) => Math.min(v, side));
  return { a, e, l, r, ends, from: [x, seen] };
};
// How many cases the end of the cut has to be another one than with x + width in f64 and the width as a difference, than with
// that sum in f32, than in exact arithmetic, and than none of them.
const wanted = { old: 100, sum: 70, exact: 70, none: 20 }, cases = [], known = new Set();
while (Object.values(wanted).some((n) => n > 0)) {
  const [W, H] = sizes[below(6)], cut = below(2) ? "x" : "y", k = 0.15 + below(3500) / 10000, left = [0, 0.25, 0.5][below(3)];
  let w, h, ww, wh;
  if (cut === "x") { h = Math.round(H * k); w = 32 / 4 + below(Math.floor(((h * W) / H - 8) * 4)) / 4; ww = Math.floor((h * 64 * W) / H); wh = h * 64; }
  else { w = Math.round(W * k); h = 32 / 4 + below(Math.floor(((w * H) / W - 8) * 4)) / 4; wh = Math.floor((w * 64 * H) / W); ww = w * 64; }
  const x = along(ww, left * 64, w * 64, W), y = along(wh, 0, h * 64, H), [old, sum, exact, now] = (cut === "x" ? x : y).ends;
  const key = [W, H, cut, w, h, left].join();
  if (known.has(key)) continue;
  const kind = wanted.old > 0 && now !== old ? "old" : wanted.sum > 0 && now !== sum ? "sum" : wanted.exact > 0 && now !== exact ? "exact" : now === old && now === sum && now === exact ? "none" : "";
  if (!kind || wanted[kind] <= 0) continue;
  known.add(key);
  wanted[kind] -= 1;
  cases.push({ W, H, cut, left, w, h, x, y });
}

const lines = [];
for (const [i, { W, H, cut, left, w, h, x, y }] of cases.entries()) {
  // A new browser for each: Chromium keeps the smaller copies of an image, and makes later ones from them.
  const browser = await chromium.launch({ args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
  const page = await browser.newPage({ viewport: { width: 180, height: 120 }, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0"><img src="${source[W]}" style="position:absolute;left:${left}px;top:0;width:${w}px;height:${h}px;object-fit:cover">`);
  await page.evaluate(() => document.images[0].decode());
  const shot = await page.screenshot(), png = PNG.sync.read(shot), seen = cut === "x" ? x : y, middle = cut === "x" ? (y.l + y.r) >> 1 : (x.l + x.r) >> 1;
  if (OUT) writeFileSync(`${OUT}/${i}.png`, shot);
  const pixels = Array.from({ length: seen.r - seen.l }, (_, k) => { const at = (cut === "x" ? middle * 180 + seen.l + k : (seen.l + k) * 180 + middle) * 4; return png.data.subarray(at, at + 3).toString("hex"); });
  lines.push([`${W} ${H}`, cut, `${left} 0 ${w} ${h}`, [x.from[0], y.from[0], x.from[1], y.from[1]].join(" "), [x.l, y.l, x.r - x.l, y.r - y.l].join(" "), pixels.join(" ")].join("\t"));
  await browser.close();
}
writeFileSync("pkg/draw/testdata/image-cuts.tsv", `${lines.join("\n")}\n`);
