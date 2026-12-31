// Elements with 3D transforms and no perspective, at random. See docs/css.md, "Transforms with a depth".
// Writes flat_3d.tsv (kind, a tab, the elements) and flat_3d.png with cells of 160 x 120, ten in a row.
// SEED and COUNT (cells of each kind) give other sets, and KEEP=20 records only the first 20 of each kind.
// Run from the root of the repository, with the packages of tools/reference.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", COUNT = Number(process.env.COUNT ?? 100), W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
let seed = Number(process.env.SEED ?? 8101);
const random = (a = 0, b = 1) => a + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (b - a);
const pick = (l) => l[Math.floor(random(0, l.length))], whole = (a, b) => Math.floor(random(a, b + 1)), maybe = (p) => random() < p;
const channels = () => `${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)}`;
// Opaque, translucent and clear, in every kind.
const color = () => { const form = random(); return form < 0.5 ? `rgb(${channels()})` : form < 0.9 ? `rgba(${channels()}, ${random(0.1, 0.9).toFixed(2)})` : "transparent"; };
const angle = (a, b) => pick([whole(a, b), whole(a, b), random(a, b).toFixed(2)]);
const place = (l, t, w, h) => `position: absolute; left: ${l}px; top: ${t}px; width: ${w}px; height: ${h}px; box-sizing: border-box`;
const look = () => [`background: ${color()}`, maybe(0.3) ? `border: ${pick([1, 2, 4])}px solid rgb(${channels()})` : "", maybe(0.3) ? `border-radius: ${pick([4, 9, 20])}px` : ""].filter(Boolean).join("; ");
const words = () => `<div style="font: ${pick([400, 700])} ${pick([13, 16, 20, 28])}px/1.2 Poppins; color: rgb(${channels()}); white-space: nowrap">${pick(["Ag 7", "Blood", "flip", "Turn 24", "Wxyz"])}</div>`;
const inside = (w, h) => pick([() => "", () => words(), () => `<div style="margin: ${whole(1, 9)}px; width: ${whole(8, w - 14)}px; height: ${whole(5, h - 12)}px; background: ${color()}"></div>`])();
const div = (style, inner = "") => `<div style="${style}">${inner}</div>`;
const back = () => (maybe(0.5) ? "; backface-visibility: hidden" : "");
const turn = (a, b) => pick([() => `rotateX(${angle(a, b)}deg)`, () => `rotateY(${angle(a, b)}deg)`, () => `rotateX(${angle(a, b)}deg)`, () => `rotateY(${angle(a, b)}deg)`, () => `rotate3d(${whole(-2, 2)}, ${whole(-2, 2)}, ${whole(1, 2)}, ${angle(a, b)}deg)`, () => `rotateX(${angle(a, b)}deg) rotateY(${angle(-60, 60)}deg)`])();
const origin = () => (maybe(0.25) ? `; transform-origin: ${whole(0, 100)}% ${whole(0, 100)}%` : "");
const size = () => { const w = whole(40, 110), h = whole(30, 84); return [whole(6, W - 6 - w), whole(6, H - 6 - h), w, h]; };
const deep = "transform-style: preserve-3d", sign = () => pick([-1, 1]);
/** Two or three children, the nearest one last if their parent is not turned over. */
const children = (w, h) => { let z = whole(-30, 0); return Array.from({ length: whole(2, 3) }, () => { z += whole(1, 25); const [cw, ch] = [whole(20, w), whole(16, h)]; return div(`${place(whole(-6, w - cw + 6), whole(-6, h - ch + 6), cw, ch)}; ${look()}; transform: translateZ(${z}px)`, maybe(0.3) ? words() : ""); }).join(""); };
const card = (w, h) => div(`${place(0, 0, w, h)}; backface-visibility: hidden; ${look()}`, words()) + div(`${place(0, 0, w, h)}; backface-visibility: hidden; ${look()}; transform: rotate${pick(["X", "Y"])}(180deg)`, words());
const nested = (own = "") => {
  const [l, t, w, h] = size(), at = place(l, t, w, h), form = random();
  if (form < 0.4) return div(`${at}; ${deep}; transform: rotate${pick(["X", "Y"])}(${angle(0, 360)}deg)${own}`, card(w, h));
  if (form < 0.7) return div(`${at}; ${deep}; transform: ${turn(-75, 75)}${own}`, children(w, h));
  const [a, b] = [angle(-80, 80), angle(-80, 80)], axis = pick(["X", "Y"]);
  return div(`${at}; ${deep}; transform: rotate${axis}(${a}deg)${own}`, div(`${place(whole(0, 9), whole(0, 9), w - 9, h - 9)}; ${look()}; transform: rotate${axis}(${b}deg)`, inside(w - 9, h - 9)));
};
const kinds = {
  depth: () => { const [l, t, w, h] = size(), part = maybe(0.3) ? 0.25 * whole(1, 3) : 0; return div(`${place(l + part, t, w, h)}; ${look()}; transform: ${pick([`translateZ(${whole(-90, 90)}px)`, `translateZ(0)`, `translate3d(${whole(-9, 9)}px, ${whole(-9, 9)}px, ${whole(-90, 90)}px)`])}${back()}`, inside(w, h)); },
  turned: () => { const [l, t, w, h] = size(); return div(`${place(l, t, w, h)}; ${look()}; transform: ${turn(-89, 89)}${origin()}`, inside(w, h)); },
  over: () => { const [l, t, w, h] = size(); return div(`${place(l, t, w, h)}; ${look()}; transform: rotate${pick(["X", "Y"])}(${sign() * angle(91, 269)}deg)${maybe(0.3) ? ` ${turn(-40, 40)}` : ""}${origin()}${back()}`, inside(w, h)); },
  nested: () => nested(),
  between: () => { const [l, t, w, h] = size(), axis = pick(["X", "Y"]), a = angle(-70, 70); return div(`${place(l, t, w, h)}; ${deep}; transform: rotate${axis}(${a}deg)`, div(maybe(0.5) ? "" : `${place(0, 0, w, h)}; transform: ${turn(-50, 50)}`, div(`${place(whole(0, 9), whole(0, 9), w - 9, h - 9)}; ${look()}; transform: rotate${axis}(${-a}deg)`, inside(w - 9, h - 9)))); },
  "made flat": (i) => nested(`; ${["overflow: hidden", `opacity: ${random(0.2, 0.9).toFixed(2)}`, "overflow: hidden", `opacity: ${random(0.2, 0.9).toFixed(2)}`, `filter: blur(${whole(0, 2)}px)`][i % 5]}`),
  edge: () => { const [l, t, w, h] = size(), axis = pick(["X", "Y"]), a = whole(5, 85), s = sign(), box = `${place(0, 0, w, h)}; ${look()}`; return div(`${place(l, t, w, h)}; ${deep}; transform: rotate${axis}(${s * a}deg)`, div(`${box}; transform: rotate${axis}(${s * (90 - a)}deg); ${maybe(0.5) ? deep : ""}`, inside(w, h) + (maybe(0.5) ? div(`${box}; transform: rotate${axis}(${-s * whole(90, 130)}deg)`) : ""))); },
  letters: () => { const [l, t, w] = size(); return div(`${place(l, t, w, 40)}; transform: ${turn(-80, 80)}${origin()}`, words()); },
};
const cells = [];
for (const [kind, make] of Object.entries(kinds)) for (let i = 0; i < COUNT; i++) cells.push({ kind, html: make(i) });
if (process.env.KEEP) cells.splice(0, cells.length, ...cells.filter((_, i) => i % COUNT < Number(process.env.KEEP)));
const font = (weight, file) => `@font-face{font-family:Poppins;font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/poppins/${file}.ttf`).toString("base64")})}`;
const faces = font(400, "Poppins-Regular") + font(700, "Poppins-Bold");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const sheet = new PNG({ width: W * 10, height: H * Math.ceil(cells.length / 10) });
await Promise.all([0, 1, 2, 3].map(async (q) => {
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><style>${faces}body{margin:0;background:#fff;overflow:hidden}*{box-sizing:border-box}</style><body></body>`);
  await page.evaluate(() => Promise.all(["400 16px Poppins", "700 16px Poppins"].map((f) => document.fonts.load(f))));
  for (let i = q; i < cells.length; i += 4) {
    await page.evaluate((html) => { document.body.innerHTML = html; }, cells[i].html);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % 10) * W, Math.floor(i / 10) * H);
  }
}));
writeFileSync(`${OUT}/flat_3d.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/flat_3d.tsv`, cells.map((c) => `${c.kind}\t${c.html}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
