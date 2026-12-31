// A border whose gradient runs along it and fades: three backgrounds on one element, as buttons with a rainbow have them. See docs/css.md, "Painting".
// The uppermost one has one opaque colour and ends at the clear border (`padding-box`). Under it one fades to clear, and the lowest one has the
// colours. Both start at the edge of the border (`border-box`), and are twice as large as the element, so that an animation can move them.
// Writes button_borders.tsv (kind, a tab, the element) and button_borders.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=10 records only the first 10 of each kind.
// The stored files are KEEP=10 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
// The limits, set before SEED=8301 was recorded. "Off" is the largest difference of a channel, in steps of 255. A corner is the square of its radius, and
// one pixel more.
// - No cell is refused, and in every cell SSIM is at least 0.985.
// - Outside of the corners at most 1 of 100 cells of a kind has a pixel that is more than 3 off, and none has one that is more than 4 off.
// - All four pixels of a square of 2 by 2 that are 4 or more off are an area. There is none in a cell without a warning. In `thin`, where every cell has the
//   warning BV5013, there is no square of 3 by 3 such pixels.
// - Single pixels at round corners may be further off. How many are 4 or more off, and the largest difference, is written down.
// If a kind misses one of these, it becomes an error. The limits stay.
// A trial set (SEED=77, 50 cells of each kind, Linux arm64) chose between three ways to cut the corners, before that. The one that
// docs/contracts/display-list.md has for layers with copies was the best: 683 pixels off in `button`, and 3,658 if each layer is cut by itself.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 8301);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const byte = () => whole(0, 255), alpha = () => +random(0.1, 0.9).toFixed(2), CLEAR = "transparent";
const solid = () => maybe(0.3) ? `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)})` : `rgb(${byte()}, ${byte()}, ${byte()})`;
const thin = () => `rgba(${byte()}, ${byte()}, ${byte()}, ${alpha()})`, any = () => pick([solid, thin, thin, () => CLEAR])();
const many = (color, low, high) => Array.from({ length: whole(low, high) }, color).join(", ");
const angle = () => pick([() => `${pick([0, 45, 90, 135, 180, 270, whole(1, 359)])}deg`, () => `to ${pick(["left", "right", "top", "bottom", "top left", "bottom right"])}`])();
// What an animation has in single frames, and round values.
const place = () => pick([() => "0%", () => `${whole(0, 200)}%`, () => `${random(0, 200).toFixed(4)}%`, () => `${random(0, 200).toFixed(4)}%`])();
const corner = () => pick([() => `${whole(3, 12)}px`, () => `${whole(3, 12)}px`, () => "9999px"])();
const button = (radius, edge, lower, size, at) => {
  const c = solid();
  return `border: ${edge}px solid transparent; border-radius: ${radius}; background-image: linear-gradient(${c}, ${c}), ${lower(c)}; background-size: ${size}; background-position: ${at}; background-clip: padding-box, border-box, border-box; background-origin: border-box`;
};
// As the project has it: opaque up to the middle, then two steps to clear.
const project = (c) => { const [r, g, b] = [byte(), byte(), byte()]; return `linear-gradient(${maybe(0.5) ? c : `rgb(${r}, ${g}, ${b})`} 50%, rgba(${r}, ${g}, ${b}, 0.6) 80%, rgba(${r}, ${g}, ${b}, 0)), linear-gradient(90deg, ${many(solid, 5, 5)})`; };
const free = () => `linear-gradient(${angle()}, ${many(any, 2, 4)}), linear-gradient(${angle()}, ${many(maybe(0.5) ? any : solid, 2, 5)})`;
const size = () => pick(["200%", "200%", "200% 100%", "100% 200%", "150%", "300% 300%", "100%"]);
const kinds = {
  // The form of the project: a border of 2 px and round corners.
  button: () => button(corner(), 2, project, "200%", place()),
  // The same without round corners.
  square: () => button("0", pick([1, 2, 3]), maybe(0.5) ? project : free, size(), place()),
  // Other widths, colours, directions and sizes, also in both directions.
  free: () => button(corner(), pick([2, 2, 3, 4]), free, size(), maybe(0.5) ? place() : `${place()} ${place()}`),
  // A border of 1 px, which has a warning.
  thin: () => button(corner(), 1, maybe(0.5) ? project : free, size(), place()),
};
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  const w = whole(40, 140), h = whole(24, 80);
  cells.push({ kind, html: `<div style="position: absolute; left: ${whole(5, W - 6 - w)}px; top: ${whole(5, H - 6 - h)}px; width: ${w}px; height: ${h}px; box-sizing: border-box; ${style()}"></div>` });
}
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style>${cells[i].html}`);
    // A value that a browser does not take would only show paper.
    const kept = await page.evaluate(() => { const s = getComputedStyle(document.body.firstChild); return `${s.backgroundImage} ${s.backgroundClip}`; });
    if (!/gradient.*gradient.*gradient.*padding-box, border-box, border-box/.test(kept)) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/button_borders.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/button_borders.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
