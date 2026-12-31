// Records the first pixel of every copy of a tile, for tile_seams.tsv: black in the first half of the tile and white in the second.
// Run it from the repository: OUT=folder node pkg/draw/testdata/capture_tile_seams.mjs
// A row has the direction, the scale, the size of the tile, its size in pixels, where the first copy begins, and for each copy
// its first pixel, counted from the box, with "." if that is black and "L" if it is still white.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT, [W, H] = [1920, 1080], START = 20, jobs = [];
const SIDES = { 1: [41, 47, 55, 61, 82, 83, 94, 97, 107, 109, 110, 40, 48, 64, 90], 1.25: [44, 88, 92, 40, 48], 1.1: [50, 100, 110, 40], 0.5: [82, 94, 110, 80] };
const UNIT = { 1: 1, 1.25: 4, 1.1: 10, 0.5: 2 };
for (const across of [false, true]) for (const s of [1, 1.25, 1.1, 0.5]) for (const f of [0, 0.13, 0.37, 0.5, 0.86, 1, 1.4, 2.3, 7.2, -0.13, -0.5, -1, -1.6, -3.3]) jobs.push({ across, s, f });
const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: W, height: H } }), rows = [];
for (const { across, s, f } of jobs) {
  const unit = UNIT[s], length = Math.floor(720 / s / unit) * unit;
  const boxes = SIDES[s].map((n, i) => ({ n, a: i * 44, p: Math.round((f * n) / unit) * unit }));
  const html = boxes.map(({ n, a, p }) => across
    ? `<i style="left:${START}px;top:${a}px;width:${length}px;height:40px;background:linear-gradient(90deg,#000 ${n / 2}px,#fff 0) ${p}px 27.3px/${n}px 36px"></i>`
    : `<i style="left:${a}px;top:${START}px;width:40px;height:${length}px;background:linear-gradient(180deg,#000 ${n / 2}px,#fff 0) 27.3px ${p}px/36px ${n}px"></i>`);
  await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}i{position:absolute}</style><div style="position:absolute;left:0;top:0;width:${W / s}px;height:${H / s}px;transform-origin:0 0;transform:scale(${s})">${html.join("")}</div>`);
  const png = PNG.sync.read(await page.screenshot());
  for (const { n, a, p } of boxes) {
    const c = Math.round((a + 14) * s), at = (k) => png.data[(across ? c * W + k : k * W + c) * 4];
    const N = Math.round(n * s), from = Math.round(START * s), to = from + Math.round(length * s), copies = [];
    for (let q = Math.round(p * s) % N || N, k = q < 0 ? q + N : q; from + k + 1 < to; k += N) {
      const [here, before] = [at(from + k), at(from + k - 1)];
      copies.push(k + (before !== 255 ? "?" : here === 0 ? "." : here === 255 ? "L" : "?"));
    }
    rows.push([across ? "across" : "down", s, n, N, Math.round(p * s), copies.join(" ")].join("\t"));
  }
}
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/tile_seams.tsv`, rows.sort().join("\n") + "\n");
console.log(process.arch, rows.length);
