// What Chromium draws of an element with a very small opacity. See docs/drawing.md, "Opacity".
// Each cell is the same colourful page of 100 x 80, once with the element and once without it. Writes faint.tsv: the kind, the opacity, how many
// pixels the element changes, the largest change of a channel in steps of 255, and the element.
// Run from the root of the repository, with the packages of tools/reference.
// Expected before the recording: where round(255 * opacity) is 0, so below 0.5 / 255 = 0.00196, no element changes a pixel. That holds for the opacity of
// one element. `product` has two that are only as faint together, and is there to be looked at. A kind that changes a pixel below the limit
// keeps its reports. From 0.00197 on `box` has to change pixels, and 0.05 and 0.5 show which kinds can change this page at all.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out";
mkdirSync(OUT, { recursive: true });
const AT = "position: absolute; left: 10px; top: 10px; width: 80px; height: 60px";
const one = (style, inside = "") => (o) => `<div style="${AT}; opacity: ${o}; ${style}">${inside}</div>`;
const fill = "position: absolute; inset: 0; ";
const kinds = {
  box: one("background: #000"),
  white: one("background: #fff"),
  gradient: one("background: linear-gradient(90deg, #000, #fff)"),
  text: one("color: #000; font: 700 40px sans-serif", "Hill"),
  outlined: one("color: #fff; font: 700 40px sans-serif; -webkit-text-stroke: 6px #000", "Hill"),
  shadow: one("box-shadow: 0 0 10px 5px #000"),
  round: one("background: #000; border-radius: 20px; overflow: hidden", `<div style="${fill}background: #fff"></div>`),
  many: one("", `<div style="${fill}background: #000"></div>`.repeat(20)),
  blurred: one("background: #000; filter: blur(3px)"),
  bright: one("background: #fff; filter: brightness(50)"),
  dropped: one("background: #000; filter: drop-shadow(8px 6px 0 #000)"),
  turned: one("background: #000; transform: scale(0.8) rotate(-2deg)"),
  // A layer of its own, as an animation has it.
  lifted: one("background: #000; will-change: opacity, transform"),
  blended: one("background: #fff; mix-blend-mode: difference"),
  "blended inside": one("", `<div style="${fill}background: #fff; mix-blend-mode: difference"></div>`),
  masked: one("background: #000; mask-image: linear-gradient(#000, transparent)"),
  "backdrop blur": one("backdrop-filter: blur(6px)"),
  "backdrop invert": one("backdrop-filter: invert(1)"),
  "backdrop bright, with a colour": one("backdrop-filter: brightness(20); background: #000"),
  "backdrop inside": one("", `<div style="${fill}backdrop-filter: invert(1)"></div>`),
  "backdrop inside, lifted": one("will-change: opacity", `<div style="${fill}backdrop-filter: blur(6px)"></div>`),
  product: (o) => `<div style="opacity: ${Math.sqrt(o)}"><div style="${AT}; opacity: ${Math.sqrt(o)}; background: #000"></div></div>`,
};
const values = [0.0004, 0.001, 0.0015, 0.0019, 0.00195, 0.00197, 0.002, 0.003, 0.005, 0.05, 0.5];
const page0 = `<!doctype html><style>body{margin:0;overflow:hidden}.page{position:absolute;inset:0;background:repeating-linear-gradient(35deg,#fff 0 7px,#d33 7px 13px,#000 13px 17px,#28c 17px 26px,#888 26px 31px)}</style><div class="page"></div>`;
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 100, height: 80 }, deviceScaleFactor: 1 });
const shot = async (html) => { await page.setContent(page0 + html); return PNG.sync.read(await page.screenshot()).data; };
const plain = await shot(""), rows = [];
for (const [kind, make] of Object.entries(kinds)) for (const o of values) {
  const html = make(o), data = await shot(html);
  let pixels = 0, most = 0;
  for (let i = 0; i < data.length; i += 4) {
    const d = Math.max(...[0, 1, 2].map((c) => Math.abs(data[i + c] - plain[i + c])));
    if (d) pixels++;
    most = Math.max(most, d);
  }
  rows.push([kind, o, pixels, most, html].join("\t"));
}
writeFileSync(`${OUT}/faint.tsv`, rows.join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, rows.length, "cells");
await browser.close();
