// A gradient that is drawn once, starts before its element and ends in it, in an element between two pixels. A light that runs over a text is such a
// gradient. A share in `background-position` counts from the element itself, or from the pixels where it is painted, and the end can be another pixel.
// All cells here are such cells. See docs/drawing.md, "Gradients with a size of their own between two pixels".
// Writes gradient_ends.tsv (kind, a tab, the element) and gradient_ends.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=10 stores only the first 10 of each kind.
// The expectation, from a trial set of 240 cells on Linux arm64 (SEED=81 COUNT=60): the copy lies where the element itself puts it, and covers a part of its
// last pixel. But nothing of it is seen after the whole pixel that is nearest to its end counted from the painted box.
// The limits, set before SEED=9103 was recorded. "Off" is the largest difference of a channel, in steps of 255.
// - No cell is refused.
// - `opaque`, `light` and `thin`: at most 1 of 100 cells of a kind has a pixel that is more than 3 off, and none has one that is more than 16 off.
// - `before`: the same, for the cells that are drawn without a warning. A copy that reaches less than a pixel into the element may be left out with BV5013.
// If a kind misses one of these, it stays an error. The limits stay.
// The stored files are KEEP=10 of that set, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 9103);
const random = (a = 0, b = 1) => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return a + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (b - a);
};
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
// Browsers lay out in steps of 1/64 px.
const cut = (v) => Math.trunc(v * 64) / 64, part = (a, b) => cut(random(a, b)), snap = (v) => Math.floor(v + 0.5);
const byte = () => whole(0, 255), solid = () => `rgb(${byte()}, ${byte()}, ${byte()})`, thin = () => `rgba(${byte()}, ${byte()}, ${byte()}, ${random(0.3, 0.9).toFixed(2)})`;
// Where a copy ends, both ways, counted from the first pixel of the element.
const ends = (from, size, own, share, add) => [size, snap(from + size) - snap(from)].map((all) => snap(cut((share / 100) * (all - own) + add) + own));
// One direction: the element, the size of the copy, and its place.
const side = (low, high, room, lowest) => {
  for (;;) {
    const size = part(low, high), from = part(5, room - size), painted = snap(from + size) - snap(from);
    const own = maybe(0.7) ? whole(15, 90) : part(15, 90), share = -(maybe(0.5) ? whole(5, 150) : +random(5, 150).toFixed(3)), add = maybe(0.5) ? 0 : whole(-100, 60);
    if ((share / 100) * (size - own) + add >= -1 || Math.abs(own - painted) <= 1) continue;
    const [a, b] = ends(from, size, own, share, add);
    if (a !== b && Math.min(a, b) >= lowest && Math.min(a, b) < painted) return { from, size, own, place: add ? `calc(${share}% + ${add}px)` : `${share}%` };
  }
};
// The other direction fills the element, or is one copy too.
const whole_side = (low, high, room) => { const size = whole(low, high); return { from: whole(5, room - size), size, own: "100%", place: "0" }; };
const cell = (colors, lowest = 2) => (i) => {
  const across = i % 3 !== 1, down = i % 3 !== 0;
  const x = across ? side(40, 140, W - 6, lowest) : whole_side(40, 140, W - 6), y = down ? side(30, 100, H - 6, lowest) : whole_side(30, 100, H - 6), px = (v) => (typeof v === "number" ? `${v}px` : v);
  const angle = pick([0, 45, 90, 90, 135, 180, whole(1, 359)]);
  return `left: ${x.from}px; top: ${y.from}px; width: ${x.size}px; height: ${y.size}px; background-image: linear-gradient(${angle}deg, ${colors()}); background-size: ${px(x.own)} ${px(y.own)}; background-position: ${x.place} ${y.place}; background-repeat: no-repeat`;
};
const kinds = {
  opaque: cell(() => Array.from({ length: whole(2, 4) }, solid).join(", ")),
  // Opaque in the middle and clear at both ends, as a light has it.
  light: cell(() => { const c = solid(); return `transparent, ${c}${maybe(0.5) ? " 50%" : ""}, ${maybe(0.3) ? c + ", " : ""}transparent`; }),
  thin: cell(() => Array.from({ length: whole(2, 4) }, () => pick([solid, thin, thin, () => "transparent"])()).join(", ")),
  // It ends up to two pixels before the element, or in its first pixel.
  before: (() => { const one = cell(() => `${solid()}, ${solid()}`, -2); return (i) => { for (;;) { const s = one(i); if (near(s)) return s; } }; })(),
};
function near(s) {
  const n = (k) => Number(s.match(new RegExp(`(?:^|; )${k}: ([\\d.]+)px`))[1]);
  const size = s.match(/background-size: (\S+) (\S+);/), place = s.match(/background-position: (calc\(.*?\)|\S+) (calc\(.*?\)|\S+);/);
  return [["left", "width", 1], ["top", "height", 2]].some(([from, long, k]) => {
    if (size[k] === "100%") return false;
    const [, share, add] = place[k].match(/(-?[\d.]+)%(?: \+ (-?\d+)px)?/);
    const [a, b] = ends(n(from), n(long), parseFloat(size[k]), Number(share), Number(add ?? 0));
    return Math.min(a, b) <= 0;
  });
}
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) cells.push({ kind, html: `<div style="position: absolute; box-sizing: border-box; ${style(i)}"></div>` });
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style>${cells[i].html}`);
    // A value that a browser does not take would only show paper.
    const kept = await page.evaluate(() => { const s = getComputedStyle(document.body.firstChild); return `${s.backgroundImage} ${s.backgroundPosition} ${s.backgroundRepeat}`; });
    if (!/gradient.*%.* no-repeat/.test(kept)) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/gradient_ends.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/gradient_ends.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
