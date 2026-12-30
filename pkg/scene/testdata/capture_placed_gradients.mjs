// Gradients with a background-size, -position and -repeat of their own, on random boxes. See docs/drawing.md, "Repeated gradients".
// Writes placed_gradients.tsv (kind, a tab, the element) and placed_gradients.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, RADIAL=1 has round gradients too, and KEEP=20 records only the first 20 of each kind.
// SEE_THROUGH=1 writes see_through_gradients instead, with colours of any alpha and three more kinds: on a page without a ground, in an opacity, and other forms of colour.
// The stored files are KEEP=20 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), RADIAL = process.env.RADIAL === "1", SEE = process.env.SEE_THROUGH === "1", NAME = SEE ? "see_through_gradients" : "placed_gradients", W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 7301);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const channels = () => `${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)}`;
let forms = false;
const other = () => maybe(0.5) ? `oklch(${random(0.3, 0.9).toFixed(2)} ${random(0, 0.12).toFixed(2)} ${whole(0, 359)} / ${whole(5, 95)}%)` : `color-mix(in srgb, rgb(${channels()}) ${whole(10, 90)}%, ${maybe(0.5) ? "transparent" : `rgba(${channels()}, 0.5)`})`;
const color = () => forms && maybe(0.6) ? other() : SEE && maybe(0.7) ? `rgba(${channels()}, ${random(0.05, 0.95).toFixed(2)})` : `rgb(${channels()})`;
const quarter = (a, b) => whole(a, b) + (maybe(0.5) ? 0 : pick([0.25, 0.5, 0.75]));

const stops = (clear) => {
  const last = clear ? "rgba(0, 0, 0, 0)" : color(), form = random();
  if (form < 0.3) return `${color()}, ${last}`;
  if (form < 0.55) return `${color()}, ${color()} ${whole(20, 80)}%, ${last}`;
  // A hard edge: in the middle of a pixel's way, or a line of some px.
  if (form < 0.8) { const at = whole(11, 88) + 0.37; return `${color()} 0% ${at}%, ${last} ${at}% 100%`; }
  const n = pick([1, 2, 4]);
  return `${color()} ${n}px, ${last} ${n}px`;
};
const gradient = (clear) => !RADIAL || maybe(0.65) ? `linear-gradient(${pick([0, 45, 90, 90, 135, 180, 180, 225, 270, whole(1, 359)])}deg, ${stops(clear)})`
  : `radial-gradient(${pick(["circle", "ellipse", "circle closest-side", "ellipse farthest-side"])} at ${pick(["center", "30% 70%", "0 0", "100% 50%"])}, ${stops(clear)})`;
const place = (px, low, high) => { const one = () => maybe(0.5) ? `${quarter(-px, px)}px` : `${whole(low, high)}%`; return `${one()} ${one()}`; };
const one = (clear) => { const side = (most) => maybe(0.6) ? `${quarter(12, most)}px` : `${whole(20, 95)}%`; return `background-image: ${gradient(clear)}; background-size: ${side(90)} ${side(70)}; background-position: ${place(50, 0, 100)}; background-repeat: no-repeat`; };
const tiles = (clear) => { const side = () => maybe(0.7) ? whole(5, 60) : quarter(5, 60), a = side(); return `background-image: ${gradient(clear)}; background-size: ${a}px ${maybe(0.5) ? a : side()}px; background-position: ${place(60, -100, 200)}`; };
const shimmer = (clear) => `background-image: ${gradient(clear)}; background-size: ${whole(150, 400)}% ${pick(["100%", "100%", "auto", `${whole(150, 300)}%`])}; background-position: ${whole(-200, 300)}% ${pick(["0", "0", "50%", `${whole(-100, 200)}%`])}${maybe(0.5) ? "; background-repeat: no-repeat" : ""}`;
const any = (list) => (i) => list[i % list.length](false);
const kinds = {
  one: () => one(false),
  tiles: () => tiles(false),
  shimmer: () => shimmer(false),
  colour: (i) => `background-color: ${color()}; ${[one, tiles][i % 2](maybe(0.5))}`,
  border: (i) => `border: ${pick([1, 2, 5, 8])}px solid rgb(${channels()}); ${any([one, tiles])(i)}`,
  moved: (i) => `${any([one, tiles, shimmer])(i)}; transform: ${pick([`translate(${random(-20, 20).toFixed(3)}px, ${random(-20, 20).toFixed(3)}px)`, `scale(${random(0.5, 2).toFixed(3)})`, `translate(${random(-10, 10).toFixed(3)}px, 0px) scale(${random(0.5, 1.5).toFixed(3)})`])}`,
  round: (i) => `border-radius: ${pick([4, 8, 12, 20, 999])}px; ${i % 4 === 3 ? `background-color: ${color()}; ${tiles(maybe(0.5))}` : any([one, tiles, shimmer])(i % 4)}`,
};
if (SEE) Object.assign(kinds, {
  clear: (i) => any([one, tiles, shimmer])(i),
  group: (i) => any([tiles, one])(i),
  forms: (i) => { forms = true; const all = any([tiles, one])(i); forms = false; return all; },
});
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  const w = whole(40, 130), h = whole(30, 100);
  const [before, after] = kind === "group" ? [`<div style="opacity: ${random(0.1, 0.9).toFixed(2)}">`, "</div>"] : ["", ""];
  cells.push({ kind, html: `${before}<div style="position: absolute; left: ${whole(5, W - 5 - w)}px; top: ${whole(5, H - 5 - h)}px; width: ${w}px; height: ${h}px; box-sizing: border-box; ${style(i)}"></div>${after}` });
}
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    const clear = cells[i].kind === "clear";
    await page.setContent(`<!doctype html><style>body{margin:0;${clear ? "" : "background:#fff;"}overflow:hidden}</style>${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot({ omitBackground: clear })), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/${NAME}.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/${NAME}.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
