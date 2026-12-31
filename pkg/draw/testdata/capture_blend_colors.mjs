// Records how Chromium rounds the colours of elements with the CSS property `mix-blend-mode`.
//
//   OUT=folder node pkg/draw/testdata/capture_blend_colors.mjs [SEED]
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes blend_colors.tsv with one line for each pair:
// the mode, the form, the colour behind, that of the element (r,g,b,alpha), the opacity of the element, and the pixel in Chromium.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const [COLUMNS, SIDE, COUNT] = [20, 4, 100];
const MODES = ["screen", "multiply", "luminosity", "overlay", "difference", "darken", "lighten"];
const FORMS = ["opaque", "alpha", "opacity", "both"];

let s = Number(process.argv[2] ?? 4821) >>> 0;
const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
const channel = () => (below(3) ? below(256) : [0, 1, 127, 128, 254, 255][below(6)]);
// Every fourth colour is grey.
const color = () => { const grey = channel(); return below(4) ? [channel(), channel(), channel()] : [grey, grey, grey]; };
const part = () => (1 + below(19)) / 20;

const browser = await chromium.launch({ headless: true, args: FLAGS });
const lines = [];
await Promise.all(MODES.flatMap((mode) => FORMS.map((form) => {
  const pairs = Array.from({ length: COUNT }, () => {
    return { mode, form, behind: [...color(), 1], own: [...color(), form === "alpha" || form === "both" ? part() : 1], opacity: form === "opacity" || form === "both" ? part() : 1 };
  });
  return { mode, form, pairs };
})).map(async ({ mode, form, pairs }) => {
  const [width, height] = [COLUMNS * SIDE, (COUNT / COLUMNS) * SIDE];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  const at = (i) => `left:${(i % COLUMNS) * SIDE}px;top:${Math.floor(i / COLUMNS) * SIDE}px;width:${SIDE}px;height:${SIDE}px`;
  const all = pairs.map((p, i) => `<div style="${at(i)};background:rgba(${p.behind})"></div><div style="${at(i)};background:rgba(${p.own});opacity:${p.opacity};mix-blend-mode:${mode}"></div>`).join("");
  await page.setContent(`<style>body{margin:0;background:#000}div{position:absolute}</style><div style="left:0;top:0;width:${width}px;height:${height}px;isolation:isolate">${all}</div>`);
  const { data } = PNG.sync.read(await page.screenshot());
  // All pixels of a pair have to be the same.
  const read = (x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)].join(",");
  pairs.forEach((p, i) => {
    const [x, y] = [(i % COLUMNS) * SIDE, Math.floor(i / COLUMNS) * SIDE], value = read(x, y);
    for (let k = 0; k < SIDE * SIDE; k++) if (read(x + (k % SIDE), y + Math.floor(k / SIDE)) !== value) throw new Error(`pair ${i} of ${mode}, ${form} is not flat`);
    lines.push([mode, form, p.behind.join(","), p.own.join(","), p.opacity, value].join("\t"));
  });
  await page.close();
}));
await browser.close();
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/blend_colors.tsv`, `${lines.sort().join("\n")}\n`);
