// A border with a gradient, made of two backgrounds: one of one opaque colour in the padding box over a gradient in the border box, with a clear
// border. See docs/css.md, "Painting".
// Writes gradient_rings.tsv (kind, a tab, the element) and gradient_rings.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=10 records only the first 10 of each kind.
// The stored files are KEEP=10 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
// The limits, set before SEED=8201 was recorded. "Off" is the largest difference of a channel, in steps of 255.
// - In every cell SSIM is at least 0.985.
// - All four pixels of a square of 2 by 2 that are 4 or more off are an area. There is none in a cell without a warning. An element with round corners and
//   a border of 1 px gets the warning BV5013, and in its cell there is no square of 3 by 3 such pixels.
// - In `square` (no round corners, on whole pixels) no pixel is more than 3 off.
// - Single pixels at round corners may be further off. How many are 4 or more off, and the largest difference, is written down.
// - If `between` misses one of these, such elements become an error. The limits stay.
// A trial set (SEED=21, 60 cells of each kind, Linux arm64) changed the rules, before that. Of 86 cells with round corners and a border of 1 px 8 had an area, up
// to three squares of 2 by 2, and none of the 94 with a wider one. Hence the warning, and hence the error for 4 of these 8, which lay between two pixels.
// In 25 of 60 cells with a transform there was an area, along whole sides, so a transform is an error too and has no kind here.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 8201);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const byte = () => whole(0, 255), alpha = () => +random(0.1, 0.9).toFixed(2), CLEAR = "transparent";
// The new ones are inside of sRGB.
const solid = (is_new) => is_new ? pick([() => `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)})`, () => `oklab(${random(0.5, 0.8).toFixed(3)} ${random(-0.06, 0.06).toFixed(3)} ${random(-0.06, 0.06).toFixed(3)})`, () => "oklch(1 0 0)", () => `color(srgb ${random().toFixed(3)} ${random().toFixed(3)} ${random().toFixed(3)})`, () => `color-mix(in srgb, rgb(${byte()}, ${byte()}, ${byte()}) ${whole(10, 90)}%, white)`])() : `rgb(${byte()}, ${byte()}, ${byte()})`;
const thin = (is_new) => is_new ? `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)} / ${alpha()})` : `rgba(${byte()}, ${byte()}, ${byte()}, ${alpha()})`;
const px = (low, high) => `${whole(low, high) + (maybe(0.5) ? 0 : pick([0.25, 0.5, 0.75]))}px`, share = (low, high) => `${whole(low, high)}%`;
const whole_angle = () => pick([() => `${pick([0, 45, 90, 135, 180, 270, whole(1, 359)])}deg`, () => `to ${pick(["left", "right", "top", "bottom", "top left", "bottom right"])}`])();
const stops = (color) => Array.from({ length: whole(2, 4) }, color).join(", ");
// The last two are what projects have: a light that follows a point, and a line of colour.
const lower = (color) => pick([
  () => `linear-gradient(${whole_angle()}, ${stops(color)})`,
  () => `radial-gradient(${pick(["circle", "ellipse", "circle farthest-side"])}${pick(["", ` at ${share(-20, 120)} ${share(-20, 120)}`])}, ${stops(color)})`,
  () => `radial-gradient(${whole(30, 200)}px circle at ${px(-20, 140)} ${px(-20, 100)}, ${color()}, ${color()}, ${color()} 100%)`,
  () => `linear-gradient(${whole_angle()}, ${color()} ${whole(0, 40)}%, ${color()} ${whole(41, 70)}%, ${color()})`,
])();
const upper = () => { const c = solid(maybe(0.4)); return pick([`linear-gradient(${c} 0 0)`, `linear-gradient(${c}, ${c})`]); };
const is_faint = () => maybe(0.5), opaque = () => { const is_new = maybe(0.4); return () => solid(is_new); };
const faint = () => { const is_new = maybe(0.4); return () => pick([thin, thin, solid, () => CLEAR])(is_new); };
const ring = (color, corner) => `border: ${pick([1, 1, 2, 4])}px solid transparent; border-radius: ${corner}; background: ${upper()} padding-box, ${lower(color())} border-box`;
const round = () => pick([() => `${whole(1, 6)}px`, () => `${whole(7, 24)}px`, () => `${whole(7, 24)}px`, () => "9999px", () => `${whole(2, 30)}px ${whole(2, 30)}px ${whole(0, 30)}px ${whole(0, 30)}px`])();
const kinds = {
  square: () => ring(is_faint() ? faint : opaque, "0"),
  opaque: () => ring(opaque, round()),
  faint: () => ring(faint, round()),
  between: () => ring(is_faint() ? faint : opaque, maybe(0.2) ? "0" : round()),
};
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  const w = whole(40, 130), h = whole(30, 100), part = () => (kind === "between" ? pick([0.2, 0.25, 0.4, 0.5, 0.7]) : 0);
  cells.push({ kind, html: `<div style="position: absolute; left: ${whole(5, W - 6 - w) + part()}px; top: ${whole(5, H - 6 - h) + part()}px; width: ${w + part()}px; height: ${h + part()}px; box-sizing: border-box; ${style(i)}"></div>` });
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
    if (!/gradient.*gradient/.test(kept)) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/gradient_rings.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/gradient_rings.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
