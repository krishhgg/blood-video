// Several linear gradients on one element, with lists of sizes, places and repeats, on random square boxes. See docs/css.md, "Painting".
// Writes gradient_layers.tsv (kind, a tab, the element) and gradient_layers.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=20 records only the first 20 of each kind.
// The stored files are KEEP=20 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
// The limits, set before SEED=7401 was recorded. In each kind at most 1 of 100 cells may be above 3 steps of 255 without a warning, and none above 4.
// With the warning BV5013 at most 1 of 100 may be above 5, and none above 6. SSIM is at least 0.985, and at most 1% of the pixels of a cell are above 40 steps.
// The one known exception is a hard edge exactly in the middle of a column or row of pixels.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 7401);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const color = () => `rgb(${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)})`;
const quarter = (a, b) => whole(a, b) + (maybe(0.5) ? 0 : pick([0.25, 0.5, 0.75]));

const alpha = () => +random(0.1, 0.9).toFixed(2);
const thin = () => `rgba(${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)}, ${alpha()})`, CLEAR = "rgba(0, 0, 0, 0)";
const paint = (p = 0.5) => (maybe(p) ? thin() : color());
const angle = () => pick([0, 45, 90, 90, 135, 180, 180, 225, 270, -45, whole(1, 359)]);
// The lowest of several is mostly opaque, and those above it let it through somewhere.
const smooth = (is_last) => is_last && maybe(0.7) ? `linear-gradient(${angle()}deg, ${color()}, ${color()})` : pick([
  () => `linear-gradient(${angle()}deg, ${CLEAR} ${whole(10, 45)}%, ${paint()} ${whole(46, 54)}%, ${CLEAR} ${whole(55, 90)}%)`,
  () => `linear-gradient(${angle()}deg, ${paint()}, ${CLEAR})`,
  () => `linear-gradient(${angle()}deg, ${thin()}, ${thin()} ${whole(20, 80)}%, ${thin()})`,
])();
const px = (low, high) => `${quarter(low, high)}px`, share = (low, high) => `${whole(low, high)}%`;
const list = (n, one) => Array.from({ length: n }, one).join(", ");
const size = () => pick([() => "100% 100%", () => "auto", () => `${whole(150, 400)}% ${pick(["100%", share(100, 300)])}`, () => `${whole(6, 60)}px ${whole(6, 60)}px`, () => `${px(20, 90)} ${px(20, 70)}`, () => `${share(20, 95)} ${share(20, 95)}`])();
const place = () => pick([() => "0 0", () => "center", () => `${share(-200, 300)} ${share(-100, 200)}`, () => `${px(-60, 60)} ${px(-60, 60)}`, () => `${share(-100, 200)} 0`])();
const repeat = () => pick(["repeat", "repeat", "no-repeat"]);
const grid = () => {
  const n = pick([1, 1, 2, 4]), line = paint(), cell = () => pick([`${whole(8, 40)}px`, `${whole(8, 40)}px ${whole(8, 40)}px`]), at = () => pick([() => "0 0", () => `${whole(-30, 30)}px ${whole(-30, 30)}px`, () => `${share(0, 100)} ${share(0, 100)}`])();
  return `background-image: linear-gradient(${line} ${n}px, ${CLEAR} ${n}px), linear-gradient(90deg, ${maybe(0.6) ? line : paint()} ${n}px, ${CLEAR} ${n}px); background-size: ${list(pick([1, 1, 2]), cell)}; background-position: ${list(pick([1, 1, 2]), at)}`;
};
const glare = () => `background-image: linear-gradient(${pick([-45, 45, 90, 135, whole(1, 359)])}deg, ${CLEAR} ${whole(20, 60)}%, ${paint(0.7)} ${whole(61, 70)}%, ${CLEAR}${maybe(0.5) ? `, ${CLEAR} 100%` : " 90%"}), ${smooth(true)}; background-size: ${whole(150, 400)}% ${whole(150, 400)}%, 100% 100%; background-position: ${share(-200, 200)} ${share(-200, 200)}, 0 0${maybe(0.6) ? "; background-repeat: no-repeat" : ""}`;
const images = () => { const n = whole(2, 4); return Array.from({ length: n }, (_, i) => smooth(i === n - 1)).join(", "); };
const lists = () => {
  const at = maybe(0.7) ? `background-position: ${list(whole(1, 5), place)}` : `background-position-x: ${list(whole(1, 4), () => (maybe(0.5) ? share(-100, 200) : px(-40, 40)))}; background-position-y: ${list(whole(1, 4), () => (maybe(0.5) ? share(-100, 200) : px(-40, 40)))}`;
  return `background-image: ${images()}; background-size: ${list(whole(1, 5), size)}; ${at}; background-repeat: ${list(whole(1, 5), repeat)}`;
};
const short = () => {
  const n = whole(2, 3);
  return `background: ${Array.from({ length: n }, (_, i) => `${smooth(i === n - 1)} ${place()} / ${size()} ${repeat()}`).join(", ")} ${paint(0.3)}`;
};
const three = (i) => [grid, glare, lists][i % 3]();
const kinds = {
  grid,
  glare,
  lists,
  short,
  colour: (i) => `background-color: ${paint(0.3)}; ${three(i)}`,
  border: (i) => `border: ${pick([1, 2, 5, 8])}px solid ${color()}; ${three(i)}`,
  moved: (i) => `${three(i)}; transform: ${pick([`translate(${random(-20, 20).toFixed(3)}px, ${random(-20, 20).toFixed(3)}px)`, `scale(${random(0.5, 2).toFixed(3)})`, `translate(${random(-10, 10).toFixed(3)}px, 0px) scale(${random(0.5, 1.5).toFixed(3)})`])}`,
};
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  const w = whole(40, 130), h = whole(30, 100);
  cells.push({ kind, html: `<div style="position: absolute; left: ${whole(5, W - 5 - w)}px; top: ${whole(5, H - 5 - h)}px; width: ${w}px; height: ${h}px; box-sizing: border-box; ${style(i)}"></div>` });
}
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style>${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/gradient_layers.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/gradient_layers.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
