// Backgrounds that only the letters show, on random elements. See docs/drawing.md, "Backgrounds in letters".
// Writes text_backgrounds.tsv (kind, a tab, the element) and text_backgrounds.png with cells of 160 x 120, ten in a row: first all
// elements, and below them the same ones as plain black letters on white, without a background, border or shadow.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=15 records only the first 15 of each kind.
// The stored files are KEEP=15 of the set that docs/drawing.md names, from Linux x86-64. Run from the root of the repository, with the
// packages of tools/reference.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 1);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const channels = () => `${whole(0, 220)}, ${whole(0, 220)}, ${whole(0, 220)}`;
// A fifth of the translucent ones is fully clear, with a hue.
const see = () => { const c = channels(), alpha = random(0.05, 0.95); return `rgba(${c}, ${alpha < 0.23 ? 0 : alpha.toFixed(2)})`; };
const color = () => { const p = random(); return p < 0.75 ? `rgb(${channels()})` : p < 0.9 ? see() : `oklch(${random(0.3, 0.8).toFixed(2)} ${random(0, 0.12).toFixed(2)} ${whole(0, 359)})`; };
const way = () => `${pick([0, 45, 90, 90, 90, 135, 180, 180, 270, whole(1, 359)])}deg${pick(["", "", " in oklab"])}`;
const round = () => `${pick(["circle", "ellipse", "circle closest-side"])} at ${pick(["center", "30% 70%", "0 0", "100% 50%"])}`;
const linear = () => `linear-gradient(${way()}, ${color()}, ${maybe(0.5) ? `${color()}${maybe(0.5) ? ` ${whole(20, 80)}%` : ""}, ` : ""}${color()})`;
const back = () => { const a = color(), n = whole(3, 20); return `repeating-linear-gradient(${way()}, ${a}, ${color()} ${n}px, ${a} ${n + whole(3, 20)}px)`; };
const image = () => pick([linear, linear, linear, () => `radial-gradient(${round()}, ${color()}, ${color()})`, back])();
const lie = () => pick([
  () => `background-size: ${pick([200, 300, whole(120, 400)])}% ${pick(["auto", "100%", "100%"])}; background-position: ${maybe(0.5) ? whole(-200, 300) : random(-100, 200).toFixed(2)}% ${pick(["0", "center"])}`,
  () => `background-size: ${whole(8, 60)}px ${whole(8, 60)}px; background-position: ${whole(-60, 60)}px ${whole(-60, 60)}px`,
  () => `background-size: ${pick([`${whole(20, 95)}%`, `${whole(20, 90)}px`])} ${pick(["100%", `${whole(20, 90)}%`])}; background-position: ${whole(0, 100)}% ${whole(0, 100)}%; background-repeat: no-repeat`,
])();
const clip = () => `${pick(["background-clip", "-webkit-background-clip"])}: text`, clear = () => pick(["color: transparent", "-webkit-text-fill-color: transparent", "color: rgba(0, 0, 0, 0)"]);
const words = () => pick(["Hago", "Quiet", "water", "Boxes", "0123", "Wave", "jg hi", "To A", "Rhythm"]);
const type = (low = 12, high = 46) => `font-family: '${pick(["Poppins", "Poppins", "PT Serif"])}'; font-size: ${maybe(0.8) ? whole(low, high) : quarter(low, high)}px; font-weight: ${pick([400, 400, 700])}${maybe(0.4) ? `; line-height: ${pick([1, 1.1, 1.4])}` : ""}${maybe(0.2) ? `; letter-spacing: ${pick(["-1px", "2px", "0.5px"])}` : ""}`;
const quarter = (a, b) => whole(a, b) + pick([0.25, 0.5, 0.75]);
const box = (style, inner) => `<div style="position: absolute; left: ${maybe(0.7) ? whole(5, 25) : quarter(5, 25)}px; top: ${maybe(0.7) ? whole(5, 25) : quarter(5, 25)}px; ${style}">${inner}</div>`;
const shift = () => `translate(${random(-10, 10).toFixed(3)}px, ${random(-10, 10).toFixed(3)}px)`;
const kinds = {
  plain: () => box(`${type()}; background: ${maybe(0.8) ? image() : color()}; ${clip()}; ${clear()}${maybe(0.4) ? `; width: ${whole(40, 130)}px` : ""}${maybe(0.3) ? `; padding: ${whole(1, 9)}px` : ""}`, words()),
  sizes: () => box(`${type()}; background-image: ${image()}; ${lie()}; ${clip()}; ${clear()}`, words()),
  // An element in a line of text, with text around it, and often text of another kind in it.
  inline: (i) => box(`${type(12, 34)}; white-space: nowrap; color: ${color()}`, `${maybe(0.5) ? "a " : ""}<span style="background-image: ${image()}; ${i % 2 ? `${lie()}; ` : ""}${clip()}; ${clear()}${maybe(0.2) ? `; padding: 0px ${whole(1, 6)}px` : ""}">${words()}${maybe(0.3) ? `<b style="font-weight: ${pick([400, 700])}">${pick(["x", "Ay"])}</b>` : ""}</span>${maybe(0.5) ? " b" : ""}`),
  dressed: (i) => box(`${type(14, 34)}; background-image: ${image()}; ${maybe(0.4) ? `${lie()}; ` : ""}${clip()}; ${[
    () => `color: rgba(${channels()}, ${random(0.1, 0.9).toFixed(2)})`,
    () => `background-color: ${color()}; ${clear()}`,
    () => `border: ${pick([1, 2, 4])}px solid rgb(${channels()}); ${clear()}`,
    () => `border-radius: ${pick([4, 9, 20])}px; padding: ${whole(0, 6)}px; ${clear()}`,
    () => `box-shadow: 0 2px 6px rgba(${channels()}, 0.5); ${clear()}`,
  ][i % 5]()}`, words()),
  moved: (i) => box(`${type(14, 34)}; background-image: ${image()}; ${maybe(0.4) ? `${lie()}; ` : ""}${clip()}; ${clear()}; ${[
    () => `transform: ${shift()}`, () => `transform: scale(${random(0.5, 1.5).toFixed(3)})`, () => `transform: ${shift()} scale(${random(0.6, 1.4).toFixed(3)})`, () => `opacity: ${random(0.1, 0.9).toFixed(2)}`,
    () => `padding: 30px; transform: rotate(${whole(-30, 30)}deg)`,
  ][i % 5]()}`, words()),
  // Lines, blocks and flex items in it, and a background that ends inside of the letters.
  blocks: (i) => box([
    () => `${type(12, 26)}; width: ${whole(50, 130)}px`, () => type(12, 30), () => `${type(12, 26)}; display: flex; gap: ${whole(2, 12)}px`, () => `${type(16, 40)}; height: ${whole(8, 24)}px; white-space: nowrap`, () => `${type(16, 40)}; overflow: hidden; width: ${whole(30, 80)}px; height: ${whole(12, 40)}px; white-space: nowrap`,
  ][i % 5]() + `; background-image: ${image()}; ${maybe(0.4) ? `${lie()}; ` : ""}${clip()}; ${clear()}`, i % 5 === 1 || i % 5 === 2 ? `<div${maybe(0.4) ? ` style="background-color: rgba(${channels()}, 0.3)"` : ""}>${words()}</div><div style="padding-left: ${whole(0, 20)}px">${words()}</div>` : `${words()} ${words()}`),
};
const cells = [];
for (const [kind, make] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) cells.push({ kind, html: make(i) });
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const font = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}.ttf`).toString("base64")})}`;
const fonts = font("Poppins", 400, "poppins/Poppins-Regular") + font("Poppins", 700, "poppins/Poppins-Bold") + font("PT Serif", 400, "ptserif/PT_Serif-Web-Regular") + font("PT Serif", 700, "ptserif/PT_Serif-Web-Bold");
const PLAIN = "*{background:none!important;color:#000!important;-webkit-text-fill-color:#000!important;border-color:transparent!important;box-shadow:none!important;opacity:1!important}html,body{background:#fff!important}";
const rows = Math.ceil(cells.length / 10), sheet = new PNG({ width: W * 10, height: H * rows * 2 });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  for (let i = q; i < cells.length; i += 4) for (const plain of [0, 1]) {
    await page.setContent(`<!doctype html><style>${fonts}body{margin:0;background:#fff;overflow:hidden}${plain ? PLAIN : ""}</style>${cells[i].html}`);
    await page.evaluate(async () => { await Promise.all([...document.fonts].map((f) => f.load())); await document.fonts.ready; });
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, (Math.floor(i / 10) + plain * rows) * H);
  }
}));
writeFileSync(`${OUT}/text_backgrounds.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/text_backgrounds.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
