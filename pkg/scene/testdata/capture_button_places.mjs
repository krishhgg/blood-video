// The border and the strip of capture_button_borders.mjs, where a real button has them: between two pixels. See docs/css.md, "Painting".
// A button is as wide as its text and in the middle of something, so it starts and ends between two pixels. Half of the boxes here get their
// place that way: a text is laid out in the middle of the page, and its box is recorded without the text. Under the button lies a strip of light
// that `translateX(-50%)` moves by a part of a pixel.
// Writes button_places.tsv (kind, a tab, the element) and button_places.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=10 stores only the first 10 of each kind.
// The stored files are KEEP=10 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
// The limits, set before SEED=8402 was recorded. "Off" is the largest difference of a channel, in steps of 255. A corner is the square of its radius, and
// one pixel more.
// - No cell is refused, and in every cell SSIM is at least 0.985.
// - Outside of the corners at most 1 of 100 cells of a kind has a pixel that is more than 3 off, and none has one that is more than 4 off.
// - All four pixels of a square of 2 by 2 that are 4 or more off are an area. There is none.
// - Single pixels at round corners may be further off. How many are 4 or more off, and the largest difference, is written down.
// If a kind misses one of these, it stays an error. The limits stay. With one exception, for `moved`: if only the outermost rows and columns of the
// strip are further off, it is drawn with the warning BV5013 and the numbers.
// Not in here: boxes that rounding to whole pixels makes higher. In trial sets (SEED=91 and 92, 50 cells of each kind, Linux arm64) the last row was up to
// 78 off there, and they stay an error.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 8402);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
// Browsers lay out in steps of 1/64 px.
const part = (a, b) => Math.floor(random(a * 64, b * 64)) / 64;
const byte = () => whole(0, 255), alpha = () => +random(0.1, 0.9).toFixed(2);
const solid = () => maybe(0.3) ? `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)})` : `rgb(${byte()}, ${byte()}, ${byte()})`;
const thin = () => `rgba(${byte()}, ${byte()}, ${byte()}, ${alpha()})`, any = () => pick([solid, thin, thin, () => "transparent"])();
const many = (color, low, high) => Array.from({ length: whole(low, high) }, color).join(", ");
const angle = () => pick([() => `${pick([0, 45, 90, 135, 180, 270, whole(1, 359)])}deg`, () => `to ${pick(["left", "right", "top", "bottom", "top left", "bottom right"])}`])();
// What an animation has in single frames, and round values.
const place = () => pick([() => "0%", () => `${whole(0, 200)}%`, () => `${random(0, 200).toFixed(4)}%`, () => `${random(0, 200).toFixed(4)}%`])();
const corner = () => pick([() => `${whole(3, 12)}px`, () => `${whole(3, 12)}px`, () => "9999px"])();
const grows = (y, h) => Math.floor(y + h + 0.5) - Math.floor(y + 0.5) > h;
const upright = (low, high, top) => { for (;;) { const h = maybe(0.6) ? whole(low, high) : part(low, high), y = maybe(0.5) ? whole(5, top - Math.ceil(h)) : part(5, top - h); if (!grows(y, h)) return { y, h }; } };
const border = (radius, edge) => {
  const c = solid(), [r, g, b] = [byte(), byte(), byte()];
  return `border: ${edge}px solid transparent; border-radius: ${radius}; background-image: linear-gradient(${c}, ${c}), linear-gradient(${maybe(0.5) ? c : `rgb(${r}, ${g}, ${b})`} 50%, rgba(${r}, ${g}, ${b}, 0.6) 80%, rgba(${r}, ${g}, ${b}, 0)), linear-gradient(90deg, ${many(solid, 5, 5)}); background-size: 200%; background-position: ${place()}; background-clip: padding-box, border-box, border-box; background-origin: border-box`;
};
const strip = () => `background-image: linear-gradient(${maybe(0.6) ? "90deg" : angle()}, ${many(pick([solid, thin, any]), 2, 5)}); background-size: 200%; background-position: ${place()}`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const paper = "<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style>";
const measure = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
// The box of a button that is as wide as its text, in the middle of the page. Only its place is taken from here.
const written = async () => {
  for (;;) {
    const text = Array.from({ length: whole(4, 14) }, () => pick([..."abcdefghiklmnoprstuvw AEGMRT"])).join("").trim();
    await measure.setContent(`${paper}<div style="display:flex;width:${W}px;height:${H}px;align-items:center;justify-content:center"><div style="box-sizing:border-box;border:2px solid;padding:0 ${whole(6, 16)}px;height:${whole(24, 60)}px;white-space:nowrap;font:${pick([12, 13, 14, 16])}px ${pick(["sans-serif", "serif"])}">${text}</div></div>`);
    const r = await measure.evaluate(() => { const r = document.body.firstChild.firstChild.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
    if (r[2] <= 146 && r[2] % 1 !== 0 && r.every((v) => v * 64 === Math.round(v * 64))) return r;
  }
};
const free = () => { const w = part(40, 140), { y, h } = upright(24, 80, H - 6); return [part(5, W - 6 - w), y, w, h]; };
const box = async (i) => { const [x, y, w, h] = i % 2 ? free() : await written(); return `left: ${x}px; top: ${y}px; width: ${w}px; height: ${h}px; `; };
const kinds = {
  // The form of the project: a border of 2 px and round corners.
  button: async (i) => (await box(i)) + border(corner(), 2),
  // The same without round corners.
  square: async (i) => (await box(i)) + border("0", pick([1, 2, 3])),
  // The strip under it: 3/5 as wide, and moved by half of its own width.
  moved: async (i) => {
    if (i % 2) { const w = part(40, 110), { y, h } = upright(5, 40, H - 30); return `left: ${part(60, 90)}px; top: ${y}px; width: ${w}px; height: ${h}px; transform: translateX(-50%); ${strip()}`; }
    const [x, y, w, h] = await written(), wide = Math.floor(w * 0.6 * 64) / 64;
    return `left: ${Math.floor((x + w / 2) * 64) / 64}px; top: ${Math.round(y + h)}px; width: ${wide}px; height: ${Math.floor(h * 0.2)}.${pick(["0", "25", "390625"])}px; transform: translateX(-50%); ${strip()}`;
  },
};
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) cells.push({ kind, html: `<div style="position: absolute; box-sizing: border-box; ${await style(i)}"></div>` });
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    await page.setContent(`${paper}${cells[i].html}`);
    // A value that a browser does not take would only show paper.
    const kept = await page.evaluate(() => { const s = getComputedStyle(document.body.firstChild); return `${s.backgroundImage} ${s.backgroundSize}`; });
    if (!/gradient.*200%/.test(kept)) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/button_places.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/button_places.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
