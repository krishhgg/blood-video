// Conic gradients, alone and where they meet the rest of a background. See docs/css.md, "Conic gradients".
// Writes conic_gradients.tsv (kind, a tab, the element) and conic_gradients.png with cells of 160 x 120, ten in a row, and conic_edges.json with the
// middles and the angles of the hard edges of each cell, for the limits. SEED and COUNT (cells of each kind) give other sets, and KEEP=20 records only
// the first 20 of each kind. The stored files are KEEP=20 of the set that docs/css.md names, from Linux x86-64.
// Run from the root of the repository, with the packages of tools/reference.
//
// The limits, set before SEED=52361 was recorded. Three sorts of pixels are counted apart: those whose centre lies within 0.01 px of a hard edge, the one
// whose centre is exactly the middle, and in `moved` those within 1 px of the border of the box, which is the same for every box. All others are at most 2
// steps of 255 off in a cell without a warning, 3 in `layers`, and 6 with the warning BV5013. In at most 1 of 100 cells of a kind a pixel may be more, and
// none more than 5 without a warning. SSIM is at least 0.985 in every cell. Of each kind at least 95 of 100 are drawn.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 52361);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const byte = () => whole(0, 255), alpha = () => +random(0.05, 0.95).toFixed(2);
// Opaque, translucent and clear colours. The new ones are inside of sRGB.
const old = () => { const f = random(); return f < 0.45 ? `rgb(${byte()}, ${byte()}, ${byte()})` : f < 0.8 ? `rgba(${byte()}, ${byte()}, ${byte()}, ${alpha()})` : "transparent"; };
const fresh = () => `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)}${maybe(0.5) ? "" : ` / ${alpha()}`})`;
// One gradient of a box of `w` by `h`: its text, its middle in the box, and the angles in degrees from the top at which its colour changes at once.
const cone = (w, h, { repeats = false, is_new = false, opaque = false } = {}) => {
  const from = pick([() => 0, () => 0, () => pick([45, 90, 180, 225, 270]), () => whole(0, 360), () => +random(-400, 400).toFixed(2)])();
  const at = pick([() => [50, 50], () => [50, 50], () => [whole(0, 100), whole(0, 100)], () => [whole(-40, 140), whole(-40, 140)]])();
  const n = whole(2, 5), low = repeats ? whole(-90, 90) : pick([0, 0, whole(-90, 90)]), high = repeats ? low + whole(20, 200) : pick([360, 360, whole(low + 10, 450)]);
  const places = Array.from({ length: n }, () => whole(low, high)).sort((a, b) => a - b);
  places[0] = low; places[n - 1] = high;
  if (maybe(0.4) && n > 2) places[1] = places[2 % n];
  places.sort((a, b) => a - b);
  const colors = places.map(() => (opaque ? `rgb(${byte()}, ${byte()}, ${byte()})` : is_new && maybe(0.6) ? fresh() : old())), hard = [];
  // A gradient that goes back to its first colour has no edge there.
  if (maybe(0.3)) colors[n - 1] = colors[0];
  for (let i = 1; i < n; i++) if (places[i] === places[i - 1]) hard.push(places[i]);
  const angles = [];
  if (repeats) for (let k = -30; k < 30; k++) for (const p of [low, ...hard]) angles.push(p + k * (high - low)); else angles.push(...hard);
  const text = `${repeats ? "repeating-" : ""}conic-gradient(${[...(from ? [`from ${from}deg`] : []), ...(at[0] === 50 && at[1] === 50 ? [] : [`at ${at[0]}% ${at[1]}%`]), ...(is_new && maybe(0.4) ? ["in oklab"] : [])].join(" ")}, ${colors.map((c, i) => `${c} ${maybe(0.5) ? `${places[i]}deg` : `${+(places[i] / 3.6).toFixed(6)}%`}`).join(", ")})`.replace("(, ", "(");
  return { text, middle: [(w * at[0]) / 100, (h * at[1]) / 100], angles: [0, ...angles.filter((a) => a >= 0 && a <= 360)].map((a) => a + from) };
};
const cells = [];
const kinds = {
  alone: (w, h) => { const g = cone(w, h); return [`background: ${g.text}`, [g]]; },
  repeating: (w, h) => { const g = cone(w, h, { repeats: true }); return [`background: ${g.text}`, [g]]; },
  oklab: (w, h) => { const g = cone(w, h, { is_new: true, repeats: maybe(0.25) }); return [`background: ${g.text}`, [g]]; },
  layers: (w, h) => {
    if (maybe(0.5)) { const all = [cone(w, h), cone(w, h, { opaque: true })]; return [`background: ${all.map((g) => g.text).join(", ")}`, all]; }
    // One copy with a size and a place in whole pixels.
    const [sw, sh] = [whole(20, w), whole(20, h)], [x, y] = [whole(-10, w - 10), whole(-10, h - 10)], g = cone(sw, sh);
    return [`background: ${g.text} ${x}px ${y}px / ${sw}px ${sh}px no-repeat${maybe(0.5) ? ` rgb(${byte()}, ${byte()}, ${byte()})` : ""}`, [{ ...g, middle: [g.middle[0] + x, g.middle[1] + y] }]];
  },
  moved: (w, h) => {
    const g = cone(w, h), angle = pick([0, 0, whole(1, 359)]), scale = pick([1, +random(0.5, 1.4).toFixed(3)]), by = pick([[0, 0], [+random(-9, 9).toFixed(2), +random(-9, 9).toFixed(2)]]);
    return [`background: ${g.text}; transform: translate(${by[0]}px, ${by[1]}px) rotate(${angle}deg) scale(${scale})`, [g], { angle, scale, by }];
  },
};
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  const w = whole(30, 130), h = whole(20, 100), left = whole(5, W - 6 - w), top = whole(5, H - 6 - h), [text, all, move = { angle: 0, scale: 1, by: [0, 0] }] = style(w, h);
  cells.push({ kind, html: `<div style="position: absolute; left: ${left}px; top: ${top}px; width: ${w}px; height: ${h}px; ${text}"></div>`, box: [left, top, w, h], move, gradients: all.map(({ middle, angles }) => ({ middle, angles })) });
}
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style>${cells[i].html}`);
    // A value that a browser does not take would only show paper.
    const kept = await page.evaluate(() => getComputedStyle(document.body.firstChild).backgroundImage);
    if (!kept.includes("conic")) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/conic_gradients.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/conic_gradients.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
writeFileSync(`${OUT}/conic_edges.json`, JSON.stringify(cells.map(({ kind, box, move, gradients }) => ({ kind, box, move, gradients }))));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
