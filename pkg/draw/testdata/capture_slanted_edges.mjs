// Records 480 bars of slanted stripes in which one pixel lies at a chosen distance from a hard edge, 0.0000001 to 0.03 px. It shows how far
// from an edge Chromium can still give a pixel the other colour. The number `SAFETY` in gradient_tiles.blood comes from these bars, see
// docs/drawing.md, "Slanted stripes close to an edge".
//
//   node pkg/draw/testdata/capture_slanted_edges.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes one PNG for each bar and cases.json to OUT, or to `out`.
// These files are not stored. SEED and COUNT give other sets.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const OUT = process.env.OUT ?? "out";
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 3301);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1));
const cases = [];
for (let i = 0; cases.length < Number(process.env.COUNT ?? 480); i++) {
  const reach = [[16, 100], [100, 800], [800, 1500], [1500, 4096]][i % 4];
  const mode = ["one", "one", "even", "any"][Math.floor(i / 4) % 4];
  let w = whole(...reach), h = whole(8, 120), s = 1;
  if (mode === "even") { s = pick([0.5, 0.75, 1.25, 1.5, 2]); w = Math.max(8, 4 * Math.round(w / s / 4)); h = Math.max(8, 4 * Math.round(h / s / 4)); }
  if (mode === "any") { s = +random(0.4, 2.5).toFixed(4); w = Math.max(8, Math.round(w / s)); h = Math.max(8, Math.round(h / s)); }
  const n = Math.ceil(Math.fround(w * Math.fround(s))), m = Math.ceil(Math.fround(h * Math.fround(s)));
  const deg = random() < 0.4 ? pick([45, 135, 225, 315]) : random() < 0.4 ? pick([30, 60, 120, 210, 330, -45, 10]) : +random(1, 359).toFixed(2);
  if (deg % 90 === 0) continue;
  const t = (deg * Math.PI) / 180, dx = Math.sin(t), dy = -Math.cos(t), L = w * Math.abs(dx) + h * Math.abs(dy);
  // The pixel, in px of the page from the tile's corner, and how far along the line it is.
  const x = ((whole(0, n - 1) + 0.5) * w) / n, y = ((whole(0, m - 1) + 0.5) * h) / m;
  const p = (x - w / 2) * dx + (y - h / 2) * dy + L / 2;
  const first = random() < 0.3 ? pick([5, 12.5, -7]) : 0, delta = (random() < 0.5 ? -1 : 1) * 10 ** random(-7, -1.5);
  const end = random() < 0.5, about = pick([8, 20, 40, 56.5, 100]);
  const k = Math.max(1, Math.round((p - first) / about)), part = +random(0.2, 0.8).toFixed(3);
  // The edge number k, at the end or in the middle of a period, lies `delta` before the pixel.
  const period = (p - delta - first) / (end ? k : k - 1 + part);
  if (!(period > 3) || period > L * 1.5) continue;
  const edge = first + period * part, stop = [first, edge, first + period].map((v) => +v.toPrecision(11));
  const move = random() < 0.4 ? [whole(1, w - 1), 0] : random() < 0.5 ? [whole(1, w - 1), whole(1, h - 1)] : [whole(1, w - 2) + pick([0.25, 0.5, 0.75]), 0];
  cases.push({ i: cases.length, w, h, s, n, m, deg, stop, move, delta, end, mode });
}
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: 4200, height: 400 }, deviceScaleFactor: 1 });
  for (let i = q; i < cases.length; i += 4) {
    const c = cases[i], [a, b, e] = c.stop;
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style><div style="position:absolute;left:0;top:0;width:${Math.ceil(4200 / c.s)}px;height:${Math.ceil(400 / c.s)}px;transform-origin:0 0;transform:scale(${c.s})"><div style="position:absolute;left:0;top:0;width:${c.w}px;height:${c.h}px;background:repeating-linear-gradient(${c.deg}deg,#000 ${a}px ${b}px,#fff ${b}px ${e}px) ${c.move[0]}px ${c.move[1]}px"></div></div>`);
    await page.screenshot({ path: `${OUT}/${i}.png`, clip: { x: 0, y: 0, width: Math.floor(c.w * c.s), height: Math.floor(c.h * c.s) } });
  }
}));
writeFileSync(`${OUT}/cases.json`, JSON.stringify(cases));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();
