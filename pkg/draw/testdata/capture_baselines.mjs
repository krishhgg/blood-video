// Records on which row of pixels Chromium puts text whose baseline is almost exactly between two rows.
//
//   node pkg/draw/testdata/capture_baselines.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes baselines.tsv. A line has
// the vertical scale and the move of the element as the display list has them, the baseline in the element, and
// the row below the last dark one of an H.
//
// The lines are all within 0.0001 px of such a tie, from 115,230 different lines of text in slow zooms by 0.9 to
// 1.3. Text that is not near a tie does not depend on the last digit.
//
// The stored file is from Linux x86-64.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const SIZE = 1000;
const f32 = Math.fround;

// The move of the element as the display list has it.
const moved = (c) => f32(c.top + f32(c.origin - f32(f32(c.scale) * c.origin)));

const cells = [];
// The zooms below share some steps.
const seen = new Set();
const near = (top, baseline, scale, origin) => {
  const y = top + origin + scale * (baseline - origin);
  if (!(y > 60 && y < 980 && Math.abs(y - Math.floor(y) - 0.5) < 1e-4)) return;
  const cell = { top, baseline, scale, origin };
  const key = [f32(scale), moved(cell), baseline].join();
  if (!seen.has(key)) cells.push(cell);
  seen.add(key);
};
for (const [top, origin] of [[0, 500], [100, 200], [37, 14], [250, 64], [0, 270], [60, 0]]) {
  for (let baseline = 21; top + baseline < 880; baseline += baseline < 60 ? 1 : 17) {
    for (let k = 1; k <= 90; k++) near(top, baseline, 1 + (0.1 * k) / 90, origin);
    for (let k = 1; k <= 100; k++) near(top, baseline, 1 + (0.1 * k) / 100, origin);
    for (let k = 1; k <= 199; k += 3) near(top, baseline, (900 + k * 2) / 1000, origin);
  }
}

const font = readFileSync("fixtures/fonts/poppins/Poppins-Bold.ttf").toString("base64");
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
await page.setContent(`<style>@font-face{font-family:P;src:url(data:font/ttf;base64,${font})}body{margin:0;background:#fff}#all div div{font:20px/28px P}</style><div style="font-family:P">H</div><div id="all"></div>`);
await page.evaluate(() => document.fonts.ready);
const lines = [];
for (let i = 0; i < cells.length; i += 20) {
  const part = cells.slice(i, i + 20);
  // The baseline of Poppins at 20 px is 21 px below the top of a line of 28 px.
  const html = part.map((c, k) => `<div style="position:absolute;left:${k * 50}px;top:${c.top}px;transform-origin:0 ${c.origin}px;transform:scale(${c.scale})"><div style="padding-top:${c.baseline - 21}px">H</div></div>`);
  await page.evaluate((inside) => { document.querySelector("#all").innerHTML = inside; }, html.join(""));
  const { data } = PNG.sync.read(await page.screenshot());
  part.forEach((c, k) => {
    let last = -1;
    for (let y = 40; y < SIZE; y++) for (let x = k * 50; x < k * 50 + 45; x++) if (data[(y * SIZE + x) * 4] < 100) last = y;
    lines.push([f32(c.scale), moved(c), c.baseline, last + 1].join("\t"));
  });
}
writeFileSync("pkg/draw/testdata/baselines.tsv", `${lines.join("\n")}\n`);
console.log(lines.length);
await browser.close();
