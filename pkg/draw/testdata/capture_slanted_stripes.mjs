// Records slanted stripes, `repeating-linear-gradient(45deg, ...)`, whose hard edges lie beside the middles of the pixels, but often very
// close to them. docs/drawing.md says how close a pixel may be: "Slanted stripes close to an edge".
//
//   node pkg/draw/testdata/capture_slanted_stripes.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It draws lots until it has 600 bars in which every pixel is further
// from an edge than the band of gradient_tiles.blood. In two of three bars one pixel is put just outside of the band. The first 16 bars whose
// closest pixel is less than 1.2 bands from an edge go to slanted_stripes.png, one below the other, and to slanted_stripes.tsv: number, scale,
// `x y w h` of the bar, the start of its first tile, and the gradient. ALL=folder also stores every bar there, SEED and COUNT give others, and
// PACK=folder takes what ALL has stored instead of a browser. The stored files are from Linux x86-64.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata", { ALL, PACK } = process.env;
for (const folder of [OUT, ALL]) if (folder) mkdirSync(folder, { recursive: true });
let seed = Number(process.env.SEED ?? 9907);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1));
const bars = [];
const bits = new DataView(new ArrayBuffer(4));
const half_step = (v) => { const n = Math.fround(Math.abs(v)); bits.setFloat32(0, n); bits.setUint32(0, bits.getUint32(0) + 1); return (bits.getFloat32(0) - n) / 2; };
/// How far rounding the ends to 32 bits can move the place at (x, y), in px along the gradient.
const reach = ([ax, ay, bx, by], ux, uy, P) => {
  const ex = Math.max(half_step(ax), half_step(bx)), ey = Math.max(half_step(ay), half_step(by)), [X, Y] = [Math.abs(ux), Math.abs(uy)];
  const along = ex * X + ey * Y, beside = 2 * (ex * Y + ey * X);
  return (x, y) => { const T = ((x - ax) * ux + (y - ay) * uy) / P; return along * (Math.abs(1 - T) + Math.abs(T)) + (beside * Math.abs((x - ax) * uy - (y - ay) * ux)) / P; };
};
const color = () => [whole(0, 255), whole(0, 255), whole(0, 255)], css = (c) => `rgb(${c})`, unlike = (c, d) => Math.max(...c.map((v, k) => Math.abs(v - d[k]))) >= 120;
const other = (c) => { for (;;) { const d = color(); if (unlike(c, d)) return d; } };
let tried = 0;
// The last digit of a sine differs between processors, so the bars are read back too.
if (PACK) bars.push(...JSON.parse(readFileSync(`${PACK}/bars.json`, "utf8")));
while (bars.length < Number(process.env.COUNT ?? 600)) {
  const i = tried++, kind = bars.length % 12, reaches = [[16, 100], [100, 800], [800, 1500], [1500, 4096]][kind % 4], mode = ["one", "even", "any"][Math.floor(kind / 4)];
  let w = whole(...reaches), h = whole(8, 120), s = 1;
  if (mode === "even") { s = pick([0.5, 0.75, 1.25, 1.5, 2]); w = Math.max(8, 4 * Math.floor(w / s / 4)); h = Math.max(8, 4 * Math.round(h / s / 4)); }
  if (mode === "any") { s = +random(0.4, 2.5).toFixed(4); w = Math.max(8, Math.floor(w / s)); h = Math.max(8, Math.round(h / s)); }
  const n = Math.ceil(Math.fround(w * Math.fround(s))), m = Math.ceil(Math.fround(h * Math.fround(s)));
  const deg = random() < 0.4 ? pick([45, 135, 225, 315]) : random() < 0.4 ? pick([30, 60, 120, 210, 330, -45, 10]) : +random(1, 359).toFixed(2);
  if (deg % 90 === 0 || n > 4096) continue;
  const t = (deg * Math.PI) / 180, dx = Math.sin(t), dy = -Math.cos(t), L = w * Math.abs(dx) + h * Math.abs(dy);
  const x = ((whole(0, n - 1) + 0.5) * w) / n, y = ((whole(0, m - 1) + 0.5) * h) / m, p = (x - w / 2) * dx + (y - h / 2) * dy + L / 2;
  const first = random() < 0.3 ? pick([5, 12.5, -7]) : 0, about = pick([8, 20, 40, 56.5, 100]), end = random() < 0.5, part = +random(0.2, 0.8).toFixed(3);
  const move = random() < 0.4 ? [whole(1, w - 1), 0] : random() < 0.5 ? [whole(1, w - 1), whole(1, h - 1)] : [whole(1, w - 2) + pick([0.25, 0.5, 0.75]), 0];
  const off = [move[0] - w, move[1] ? move[1] - h : 0], at = mode === "any" ? [0, 0] : [4 * whole(0, 40), 4 * whole(0, 25)];
  const ends = (P) => { const A = [w / 2 - (dx * L) / 2 + dx * first, h / 2 - (dy * L) / 2 + dy * first]; return [...A, A[0] + dx * P, A[1] + dy * P]; };
  const listed = (P) => ends(P).map((v, k) => v + off[k % 2] + at[k % 2]);
  const band = (P) => { const own = reach(ends(P), dx, dy, P), list = reach(listed(P), dx, dy, P); return (X, Y) => { const T = ((X - ends(P)[0]) * dx + (Y - ends(P)[1]) * dy) / P; return 6 * (own(X, Y) + 2 ** -24 * P * (Math.abs(T) + 1)) + list(X + off[0] + at[0], Y + off[1] + at[1]); }; };
  let period = +(about * random(0.9, 1.1)).toFixed(3), delta = 0;
  if (i % 3) {
    const k = Math.max(1, Math.round((p - first) / about)), steps = end ? k : k - 1 + part;
    delta = (random() < 0.5 ? -1 : 1) * band((p - first) / steps)(x, y) * 1.05 * 10 ** random(0, 0.98);
    period = (p - delta - first) / steps;
  }
  if (!(period > 3) || period > L * 1.5) continue;
  period = +period.toPrecision(11);
  const wide_of = band(period), E = ends(period);
  // The numbers as a list has them.
  const F = listed(period).map(Math.fround), back = [F[0] - off[0] - at[0], F[1] - off[1] - at[1], F[2] - off[0] - at[0], F[3] - off[1] - at[1]], g = (back[2] - back[0]) ** 2 + (back[3] - back[1]) ** 2, middle = Math.fround(part);
  let near = Infinity;
  const line = reach(E, dx, dy, period), wl = reach(listed(period), dx, dy, period);
  for (let q = 0; q < m && near > 1; q++) for (let r = 0; r < n; r++) {
    const X = ((r + 0.5) * w) / n, Y = ((q + 0.5) * h) / m, T = ((X - back[0]) * (back[2] - back[0]) + (Y - back[1]) * (back[3] - back[1])) / g, f = T - Math.floor(T), d = Math.min(f, 1 - f, Math.abs(f - middle)) * period;
    // Most pixels are far from every edge.
    if (d > 0.5) continue;
    const b = 6 * (line(X, Y) + 2 ** -24 * period * (Math.abs(T) + 1)) + wl(X + off[0] + at[0], Y + off[1] + at[1]);
    if (d / b < near) { near = d / b; if (near <= 1) break; }
  }
  if (near <= 1) continue;
  const c1 = color(), soft = random() < 0.4, mild = (c) => (soft ? c.map((v) => Math.min(255, Math.max(0, v + whole(-40, 40)))) : c);
  let c2, c3, c4;
  do { c2 = mild(c1); c3 = other(c2); c4 = mild(c3); } while (!unlike(c4, c1));
  const edge = first + period * part, e = first + period;
  const paint = `repeating-linear-gradient(${deg}deg,${css(c1)} ${first}px,${css(c2)} ${+edge.toPrecision(11)}px,${css(c3)} ${+edge.toPrecision(11)}px,${css(c4)} ${+e.toPrecision(11)}px)`;
  const stop = (o, c) => [o, ...c.map((v) => v / 255), 1].join(",");
  const B = listed(period);
  bars.push({ i: bars.length, w, h, s, x: at[0], y: at[1], move_x: off[0], move_y: off[1], start: B.slice(0, 2), end: B.slice(2), stops: [stop(0, c1), stop(part, c2), stop(part, c3), stop(1, c4)].join("/"), place: move, paint, mode, deg, period, near, delta });
}
const pictures = [];
if (PACK) for (const b of bars) pictures.push(readFileSync(`${PACK}/${b.i}.png`));
else {
  const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
  await Promise.all([0, 1, 2, 3].map(async (q) => {
    const page = await browser.newPage({ viewport: { width: 4600, height: 700 }, deviceScaleFactor: 1 });
    for (let i = q; i < bars.length; i += 4) {
      const c = bars[i];
      await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style><div style="position:absolute;left:0;top:0;width:${Math.ceil(4600 / c.s)}px;height:${Math.ceil(700 / c.s)}px;transform-origin:0 0;transform:scale(${c.s})"><div style="position:absolute;left:${c.x}px;top:${c.y}px;width:${c.w}px;height:${c.h}px;background:${c.paint} ${c.place[0]}px ${c.place[1]}px"></div></div>`);
      pictures[i] = await page.screenshot({ clip: { x: c.x * c.s, y: c.y * c.s, width: Math.floor(c.w * c.s), height: Math.floor(c.h * c.s) } });
    }
  }));
  console.log(browser.version(), process.platform, process.arch, bars.length, "bars");
  await browser.close();
}
if (ALL) { bars.forEach((b) => writeFileSync(`${ALL}/${b.i}.png`, pictures[b.i])); writeFileSync(`${ALL}/bars.json`, JSON.stringify(bars)); }
const kept = bars.filter((b) => b.near < 1.2).slice(0, 16), read = kept.map((b) => PNG.sync.read(pictures[b.i]));
const sheet = new PNG({ width: Math.max(...read.map((p) => p.width)), height: read.reduce((sum, p) => sum + p.height, 0) });
let row = 0;
for (const p of read) { PNG.bitblt(p, sheet, 0, 0, p.width, p.height, 0, row); row += p.height; }
// What is beside a bar is not looked at.
for (let k = 3; k < sheet.data.length; k += 4) sheet.data[k] = 255;
writeFileSync(`${OUT}/slanted_stripes.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/slanted_stripes.tsv`, kept.map((b) => [b.i, b.s, `${b.x} ${b.y} ${b.w} ${b.h}`, `${b.x + b.move_x} ${b.y + b.move_y}`, `linear:${[...b.start, ...b.end].map(Math.fround)}:srgb:repeat:${b.stops}`].join("\t") + "\n").join(""));
