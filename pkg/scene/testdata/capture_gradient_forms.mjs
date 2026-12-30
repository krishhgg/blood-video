// Radial and repeating gradients, and those mixed in Oklab, where they meet the rest of a background: a size and a place of their own, several
// layers, a border, a transform, round corners, a box between two pixels, and sums. See docs/css.md, "Gradients".
// Writes gradient_forms.tsv (kind, a tab, the element) and gradient_forms.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=12 records only the first 12 of each kind.
// The stored files are KEEP=12 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
// The limits, set before SEED=8101 was recorded, are those of capture_gradient_layers.mjs. In each kind but `round` at most 1 of 100 cells may be above
// 3 steps of 255 without a warning, and none above 4. With the warning BV5013 at most 1 of 100 may be above 5, and none above 6. SSIM is at least 0.985
// in every cell. `round` counts only for SSIM, because the corners of all boxes differ by more. Of each kind at least 80 of 100 are drawn, so that
// a report by name does not hide a miss. A cell above a limit only at pixels whose centre lies within 0.01 px of a hard change of colour is counted apart.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 8101);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const byte = () => whole(0, 255), alpha = () => +random(0.1, 0.9).toFixed(2), CLEAR = "transparent";
// The new ones are inside of sRGB.
const solid = (is_new) => is_new ? pick([() => `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)})`, () => `oklab(${random(0.5, 0.8).toFixed(3)} ${random(-0.06, 0.06).toFixed(3)} ${random(-0.06, 0.06).toFixed(3)})`, () => "oklch(1 0 0)", () => `color(srgb ${random().toFixed(3)} ${random().toFixed(3)} ${random().toFixed(3)})`, () => `color-mix(in srgb, rgb(${byte()}, ${byte()}, ${byte()}) ${whole(10, 90)}%, white)`])() : `rgb(${byte()}, ${byte()}, ${byte()})`;
const thin = (is_new) => is_new ? `oklch(${random(0.5, 0.8).toFixed(3)} ${random(0, 0.1).toFixed(3)} ${whole(0, 359)} / ${alpha()})` : `rgba(${byte()}, ${byte()}, ${byte()}, ${alpha()})`;
const px = (low, high) => `${whole(low, high) + (maybe(0.5) ? 0 : pick([0.25, 0.5, 0.75]))}px`, share = (low, high) => `${whole(low, high)}%`;
const list = (n, one) => Array.from({ length: n }, one).join(", ");
const angle = () => pick([() => `${pick([0, 45, 90, 135, 180, 270, whole(1, 359)])}deg`, () => `to ${pick(["left", "right", "top", "bottom", "top left", "bottom right"])}`, () => `${random(0, 1).toFixed(3)}turn`])();
const spot = () => pick([() => "", () => " at center", () => ` at ${share(-20, 120)} ${share(-20, 120)}`, () => ` at ${px(-20, 80)} ${px(-20, 60)}`, () => ` at ${pick(["left", "right top", "bottom", "top"])}`])();
const oval = () => pick([() => "circle", () => "ellipse", () => `${pick(["circle", "ellipse"])} ${pick(["closest-side", "farthest-side", "closest-corner", "farthest-corner"])}`, () => px(10, 80), () => `${px(10, 80)} ${px(10, 60)}`, () => `${share(20, 90)} ${share(20, 90)}`])();
const space = () => pick(["", "", "", " in oklab", " in srgb"]);
// A smooth one. It is opaque, or lets what is below it through. `repeats` only with places in px, so that it has a length.
const smooth = (is_opaque, sums = false) => {
  const is_new = maybe(0.35), color = () => (is_opaque ? solid(is_new) : pick([thin, solid, () => CLEAR])(is_new)), repeats = maybe(0.35), is_oval = maybe(0.65);
  const way = is_oval ? `${sums ? pick([() => `circle calc(${px(5, 40)} * 2)`, () => `calc(${px(5, 30)} + 10px) calc(${share(10, 40)} * 2)`])() : oval()}${sums ? ` at calc(${share(10, 90)} - ${px(1, 9)}) calc(${px(5, 40)} + 3px)` : spot()}` : sums ? `calc(${whole(0, 90)}deg * ${pick([2, 3, 0.5])})` : angle();
  if (repeats) {
    const from = pick([0, 0, whole(-20, 20)]), length = whole(12, 60), first = color();
    // Back to the first colour, so that no copy has a hard change.
    return `repeating-${is_oval ? "radial" : "linear"}-gradient(${way.replace(/closest-(side|corner)/, "farthest-$1")}${space()}, ${first} ${sums ? `calc(${from}px + 1px)` : `${from}px`}, ${color()} ${from + Math.round(length / 2)}px, ${first} ${from + length}px)`;
  }
  const n = whole(2, 4), places = Array.from({ length: n }, () => whole(-10, 115)).sort((a, b) => a - b);
  return `${is_oval ? "radial" : "linear"}-gradient(${way}${space()}, ${Array.from({ length: n }, (_, i) => `${color()}${maybe(0.4) ? "" : sums ? ` calc(${places[i]}% + ${i * 3}px)` : ` ${places[i] + i * 6}%`}`).join(", ")})`;
};
const size = () => pick([() => "100% 100%", () => `${whole(150, 400)}% ${pick(["100%", share(100, 300)])}`, () => `${whole(12, 60)}px ${whole(12, 60)}px`, () => `${px(20, 90)} ${px(20, 70)}`, () => `${share(20, 95)} ${share(20, 95)}`])();
const place = () => pick([() => "0 0", () => "center", () => `${share(-200, 300)} ${share(-100, 200)}`, () => `${px(-60, 60)} ${px(-60, 60)}`])();
const repeat = () => pick(["repeat", "repeat", "no-repeat"]);
const sized = () => `background: ${smooth(maybe(0.5))} ${place()} / ${size()} ${repeat()}${maybe(0.4) ? ` ${solid(false)}` : ""}`;
const layers = () => {
  const n = whole(2, 3), images = Array.from({ length: n }, (_, i) => smooth(i === n - 1 && maybe(0.7)));
  if (maybe(0.4)) return `background-image: ${images.join(", ")}`;
  return `background-image: ${images.join(", ")}; background-size: ${list(whole(1, 3), size)}; background-position: ${list(whole(1, 3), place)}; background-repeat: ${list(whole(1, 3), repeat)}`;
};
// A glow of one size over an opaque layer or a colour, as many projects have it.
const glow = () => {
  const r = whole(15, 90), light = `radial-gradient(${pick([`${r}px circle`, `circle ${r}px`, "circle", "ellipse"])} at ${pick([() => `${px(-20, 120)} ${px(-20, 90)}`, () => `${share(0, 100)} ${share(0, 100)}`])()}, ${solid(maybe(0.5))}, ${maybe(0.5) ? `${solid(maybe(0.5))}, ` : ""}${CLEAR} ${pick(["", "70%", "100%"])})`;
  return maybe(0.5) ? `background: ${light}, ${solid(maybe(0.5))}` : `background-image: ${light}, ${smooth(true)}`;
};
const any = (i) => [() => `background: ${smooth(maybe(0.5))}`, sized, layers, glow][i % 4]();
const kinds = {
  sized,
  layers,
  glow,
  dots: () => { const n = pick([1, 1, 1.5, 2]), s = whole(8, 40); return `background-color: ${solid(false)}; background-image: radial-gradient(${pick(["", "circle, ", "circle at center, ", "circle at 1px 1px, "])}${pick([thin, solid])(maybe(0.3))} ${n}px, ${CLEAR} ${maybe(0.5) ? n : n + 1}px); background-size: ${s}px ${maybe(0.7) ? s : whole(8, 40)}px${maybe(0.4) ? `; background-position: ${place()}` : ""}`; },
  sums: () => `background: ${smooth(maybe(0.5), true)}`,
  between: () => `background: ${smooth(maybe(0.5))}${maybe(0.3) ? `, ${smooth(true)}` : ""}`,
  border: (i) => `border: ${pick([1, 2, 5, 8])}px solid ${solid(false)}; ${any(i)}`,
  moved: (i) => `${any(i)}; transform: ${pick([`translate(${random(-20, 20).toFixed(3)}px, ${random(-20, 20).toFixed(3)}px)`, `scale(${random(0.5, 2).toFixed(3)})`, `translate(${random(-10, 10).toFixed(3)}px, 0px) scale(${random(0.5, 1.5).toFixed(3)})`])}`,
  round: () => `border-radius: ${whole(4, 40)}px; background: ${smooth(maybe(0.5))}${maybe(0.4) ? ` ${solid(false)}` : ""}`,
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
    if (!kept.includes("gradient")) throw new Error(`not valid: ${cells[i].html}`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/gradient_forms.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/gradient_forms.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
