// Gradients with a background-size, -position and -repeat of their own, on random boxes. See docs/drawing.md, "Repeated gradients".
// Writes placed_gradients.tsv (kind, a tab, the element) and placed_gradients.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, RADIAL=1 has round gradients too, and KEEP=20 records only the first 20 of each kind.
// SEE_THROUGH=1 writes see_through_gradients instead, with colours of any alpha and three more kinds: on a page without a ground, in an opacity, and other forms of colour.
// REPEATING=1 writes repeating_gradients instead: circles, gradients that repeat inside of a copy, both between two pixels, on an element
// in a line of text, and with a colour, a border, a transform or round corners. A third of their colours are translucent, or in `oklch()`.
// CLEAR=1 with it makes a fifth of the translucent ones fully clear.
// EDGES=1 writes edge_gradients instead: one copy that is almost as large as its box or below 1 px, and hard edges at 45 degrees, half of
// them through the centres of pixels. If more than one of these three is set, EDGES counts first, then REPEATING.
// STEPS=1 writes stepped_gradients instead of all others: grids, dots and stripes with a hard step between a colour and `transparent`, soft
// ends in `transparent`, and all of these between two pixels and on an element in a line of text.
// The stored files are KEEP=20 of the set that docs/css.md names, from Linux x86-64. Run from the root of the repository, with the packages of tools/reference.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), RADIAL = process.env.RADIAL === "1", SEE = process.env.SEE_THROUGH === "1", REPEATING = process.env.REPEATING === "1", EDGES = process.env.EDGES === "1", STEPS = process.env.STEPS === "1", NAME = STEPS ? "stepped_gradients" : EDGES ? "edge_gradients" : REPEATING ? "repeating_gradients" : SEE ? "see_through_gradients" : "placed_gradients", W = 160, H = 120;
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
if (REPEATING) {
  // CLEAR=1 makes a fifth of the translucent ones fully clear, with a hue. All else stays as it is without it.
  const see = () => { const c = channels(), alpha = random(0.05, 0.95); return `rgba(${c}, ${process.env.CLEAR === "1" && alpha < 0.23 ? 0 : alpha.toFixed(2)})`; };
  const paint = () => { const p = random(); return p < 0.67 ? `rgb(${channels()})` : p < 0.84 ? see() : `oklch(${random(0.3, 0.9).toFixed(2)} ${random(0, 0.12).toFixed(2)} ${whole(0, 359)})`; };
  const way = () => `${pick([0, 45, 90, 90, 135, 180, 180, 270, whole(1, 359)])}deg`, space = () => pick(["", "", "", " in oklab", " in srgb"]);
  const oval = () => `${pick(["circle", "ellipse", "circle closest-side", "ellipse farthest-side", `circle ${whole(5, 40)}px`, `${whole(5, 60)}% ${whole(5, 60)}%`])} at ${pick(["center", "30% 70%", "0 0", "100% 50%", `${whole(0, 30)}px ${whole(0, 30)}px`])}`;
  const plain = () => { const a = paint(), b = paint(); return pick([() => `${a}, ${b}`, () => `${a}, ${paint()} ${whole(20, 80)}%, ${b}`, () => { const n = pick([1, 2, 4]); return `${a} ${n}px, ${b} ${n}px`; }])(); };
  // Stripes, which come back to the first colour at once, and waves, which come back to it slowly.
  const again = () => { const a = paint(), b = paint(), n = whole(2, 15), m = n + whole(2, 15); return pick([() => `${a} 0px, ${a} ${n}px, ${b} ${n}px, ${b} ${m}px`, () => `${a}, ${b} ${n}px, ${a} ${m}px`, () => `${a}, ${b} ${m}px`, () => `${a} ${whole(0, 10)}%, ${b} ${whole(12, 40)}%`])(); };
  const round = () => `radial-gradient(${oval()}${space()}, ${plain()})`;
  const back = () => maybe(0.7) ? `repeating-linear-gradient(${way()}${space()}, ${again()})` : `repeating-radial-gradient(${oval()}${space()}, ${again()})`;
  const lie = (i) => [
    () => `background-size: ${pick([`${quarter(12, 90)}px`, `${whole(20, 95)}%`])} ${pick([`${quarter(12, 70)}px`, `${whole(20, 95)}%`])}; background-position: ${place(50, 0, 100)}; background-repeat: no-repeat`,
    () => { const a = maybe(0.7) ? whole(5, 60) : quarter(5, 60); return `background-size: ${a}px ${maybe(0.5) ? a : whole(5, 60)}px; background-position: ${place(60, -100, 200)}`; },
    () => `background-size: ${whole(150, 400)}% ${pick(["100%", "auto", `${whole(150, 300)}%`])}; background-position: ${whole(-150, 150)}% ${pick(["0", "50%"])}`,
  ][i % 3]();
  const either = () => (maybe(0.5) ? round : back)(), any = (i) => `background-image: ${either()}; ${lie(i)}`;
  const steps = (a, b) => whole(a * 64, b * 64) / 64;
  for (const kind of Object.keys(kinds)) delete kinds[kind];
  Object.assign(kinds, {
    radial: (i) => `background-image: ${round()}; ${lie(i)}`,
    repeating: (i) => `background-image: ${back()}; ${lie(i)}`,
    // Its place and its size are written once more, after those of all kinds.
    between: (i) => `left: ${steps(5, 20)}px; top: ${steps(5, 15)}px; width: ${steps(40, 130)}px; height: ${steps(30, 90)}px; ${any(i)}`,
    inline: (i) => any(i),
    dressed: (i) => `${any(i)}; ${[() => `background-color: ${paint()}`, () => `border: ${pick([1, 2, 5, 8])}px solid rgb(${channels()})`, () => `transform: ${pick([`translate(${random(-20, 20).toFixed(3)}px, ${random(-20, 20).toFixed(3)}px)`, `scale(${random(0.5, 2).toFixed(3)})`])}`][Math.floor(i / 3) % 3]()}`,
    round: (i) => `${any(i)}; border-radius: ${pick([4, 8, 12, 20, 999])}px`,
  });
}
if (EDGES) {
  for (const kind of Object.keys(kinds)) delete kinds[kind];
  const paint = () => { const p = random(), c = channels(); return p < 0.7 ? `rgb(${c})` : p < 0.8 ? `rgba(${c}, 0)` : `rgba(${c}, ${random(0.05, 0.95).toFixed(2)})`; };
  const plain = () => pick([() => { const c = paint(); return `linear-gradient(${c}, ${c})`; }, () => `linear-gradient(${pick([0, 90, 180, 270, whole(1, 359)])}deg, ${paint()}, ${paint()})`, () => `radial-gradient(circle, ${paint()}, ${paint()})`])();
  const size = () => pick([() => `${whole(1, 80) / 64}px`, () => `${random(0.02, 2).toFixed(2)}%`, () => `${random(98.6, 100.9).toFixed(2)}%`, () => `calc(100% - ${whole(-40, 40) / 64}px)`])();
  const other = () => pick(["100%", "40%", `${whole(10, 60)}px`]), where = () => pick(["0", "0", "0", "100%", "50%", `${whole(0, 60)}px`]);
  Object.assign(kinds, {
    wide: () => `background-image: ${plain()}; background-size: ${size()} ${other()}; background-position: ${where()} ${where()}; background-repeat: no-repeat`,
    high: () => `background-image: ${plain()}; background-size: ${other()} ${size()}; background-position: ${where()} ${where()}; background-repeat: no-repeat`,
    // Its own size is written once more, so that a share of it is a quarter of a pixel.
    diagonal: (i) => { const n = 4 * whole(10, 25) + pick([0, 0, 1, 2]), [a, b] = [paint(), paint()], at = pick([25, 50, 50, 75]);
      const image = `linear-gradient(${pick([45, 135, 225, 315])}deg, ${a} ${at}%, ${b} ${at}%)`;
      return i % 2 ? `width: 130px; height: 100px; background: ${image} ${whole(0, 20)}px ${whole(0, 10)}px / ${n}px ${n}px no-repeat` : `width: ${n}px; height: ${n}px; background-image: ${image}`; },
  });
}
if (STEPS) {
  for (const kind of Object.keys(kinds)) delete kinds[kind];
  const paint = () => { const p = random(), c = channels(); return p < 0.5 ? `rgb(${c})` : p < 0.8 ? `rgba(${c}, ${random(0.05, 0.95).toFixed(2)})` : p < 0.9 ? `oklch(${random(0.3, 0.9).toFixed(2)} ${random(0, 0.12).toFixed(2)} ${whole(0, 359)})` : `rgba(${c}, 0)`; };
  // Next to a fully clear colour stands one that can be seen, or the cell would show nothing.
  const next = (c) => c.endsWith(", 0)") ? `rgb(${channels()})` : "transparent";
  const thin = () => pick([1, 1, 1, 2, 2, 3, 1.5]), side = () => pick([8, 10, 16, 20, 24, 30, 32, 40, whole(6, 50)]);
  const where = () => pick(["0 0", "0 0", "center", `${whole(-20, 20)}px ${whole(-20, 20)}px`]);
  const grid = () => { const n = thin(), s = side(), c = paint(); return `background-image: linear-gradient(${pick([0, 90, 90, 180, 180, 270])}deg, ${c} ${n}px, ${next(c)} ${n}px); background-size: ${s}px ${maybe(0.7) ? s : side()}px; background-position: ${where()}`; };
  const dots = () => { const n = thin(), s = side(), c = paint(); return `background-image: radial-gradient(${pick(["", "circle, ", "circle at center, ", `circle at ${n}px ${n}px, `])}${c} ${n}px, ${next(c)} ${n}px); background-size: ${s}px ${s}px; background-position: ${where()}`; };
  const stripes = () => { const n = pick([1, 2, 4, 5, 8, 10, whole(1, 14)]), m = n + pick([1, 2, n, n, whole(1, 14)]), c = paint(), e = next(c), way = pick([0, 45, 45, 45, 90, 90, 135, -45, 180, whole(1, 359)]);
    const list = pick([() => `${e} 0 ${n}px, ${c} ${n}px ${m}px`, () => `${c} 0 ${n}px, ${e} ${n}px ${m}px`, () => `${e}, ${e} ${n}px, ${c} ${n}px, ${c} ${m}px`])();
    return `background-image: repeating-linear-gradient(${way}deg, ${list})${pick(["", "", `; background-size: ${side()}px ${side()}px; background-position: ${where()}`, `; background-size: ${whole(20, 95)}% ${whole(20, 95)}%; background-repeat: no-repeat; background-position: ${where()}`])}`; };
  const soft = () => { const c = paint(), e = next(c), s = side(), size = pick([`${s}px ${s}px`, "200% 100%", `${whole(20, 90)}px ${whole(20, 60)}px; background-repeat: no-repeat`]);
    return `background-image: ${pick([() => `linear-gradient(${whole(0, 7) * 45}deg, ${e}, ${c}, ${e})`, () => `linear-gradient(${whole(0, 7) * 45}deg, ${c}, ${e} ${whole(30, 90)}%)`, () => `radial-gradient(circle, ${c}, ${e} ${whole(30, 90)}%)`])()}; background-size: ${size}`; };
  const any = (i) => [grid, dots, stripes, soft][i % 4](), steps = (a, b) => whole(a * 64, b * 64) / 64;
  Object.assign(kinds, { grid, dots, stripes, soft,
    between: (i) => `left: ${steps(5, 20)}px; top: ${steps(5, 15)}px; width: ${steps(40, 130)}px; height: ${steps(30, 90)}px; ${any(i)}`,
    inline: (i) => any(i),
  });
}
const cells = [];
for (const [kind, style] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) {
  if (kind === "inline") {
    cells.push({ kind, html: `<div style="position: absolute; left: ${whole(5, 30)}px; top: ${whole(5, 40)}px; font-family: 'Poppins'; font-size: ${whole(12, 40)}px"><span style="padding: 0px ${whole(10, 45)}px; ${style(i)}">\u00a0</span></div>` });
    continue;
  }
  const w = whole(40, 130), h = whole(30, 100);
  const [before, after] = kind === "group" ? [`<div style="opacity: ${random(0.1, 0.9).toFixed(2)}">`, "</div>"] : ["", ""];
  cells.push({ kind, html: `${before}<div style="position: absolute; left: ${whole(5, W - 5 - w)}px; top: ${whole(5, H - 5 - h)}px; width: ${w}px; height: ${h}px; box-sizing: border-box; ${style(i)}"></div>${after}` });
}
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const font = REPEATING || STEPS ? `@font-face{font-family:Poppins;src:url(data:font/ttf;base64,${readFileSync("fixtures/fonts/poppins/Poppins-Regular.ttf").toString("base64")})}` : "";
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) {
    const clear = cells[i].kind === "clear";
    await page.setContent(`<!doctype html><style>${font}body{margin:0;${clear ? "" : "background:#fff;"}overflow:hidden}</style>${cells[i].html}`);
    if (font) await page.evaluate(async () => { await document.fonts.load("20px Poppins"); await document.fonts.ready; });
    PNG.bitblt(PNG.sync.read(await page.screenshot({ omitBackground: clear })), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/${NAME}.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/${NAME}.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
