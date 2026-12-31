// What a depth without a perspective changes in Chromium. See docs/css.md, "Transforms with a depth".
// Each line of depth-pairs.html.tsv is an element with translateZ() or translate3d(), all cells of the kind "depth" of
// capture_flat_3d.mjs with SEED=90417. Each is drawn with its depth and moved the same way without it.
// Writes depth-pairs.tsv: the cell, then four counts for each of three comparisons: pixels that differ, pixels more than
// 2 steps away, pixels more than 16 steps away, and the largest step. The comparisons: the same page twice, with and without
// the depth, and the latter with backface-visibility taken from both.
// The line, set before the recording from other cells, is for the second comparison only: in every cell at most 10 pixels more
// than 2 steps away, and none more than 16.
// Run from the root of the repository, with the packages of tools/reference.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright"), { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "out", W = 160, H = 120;
mkdirSync(OUT, { recursive: true });
const cells = readFileSync(process.env.CELLS ?? "pkg/scene/testdata/depth-pairs.html.tsv", "utf8").trim().split("\n");
const flat = (html) => html.replace(/translateZ\([^)]*\)/, "translate(0px, 0px)").replace(/translate3d\(([^,]*), ([^,]*), [^)]*\)/, "translate($1, $2)");
const backless = (html) => html.replace("; backface-visibility: hidden", "");
for (const html of cells) if (flat(html) === html || /translateZ|translate3d/.test(flat(html))) throw new Error("A cell without exactly one depth.");
const font = (weight, file) => `@font-face{font-family:Poppins;font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/poppins/${file}.ttf`).toString("base64")})}`;
const faces = font(400, "Poppins-Regular") + font(700, "Poppins-Bold");
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><style>${faces}body{margin:0;background:#fff;overflow:hidden}*{box-sizing:border-box}</style><body></body>`);
await page.evaluate(() => Promise.all(["400 16px Poppins", "700 16px Poppins"].map((f) => document.fonts.load(f))));
const shot = async (html) => {
  await page.evaluate((html) => { document.body.innerHTML = html; }, html);
  return PNG.sync.read(await page.screenshot());
};
const compare = (a, b) => {
  const steps = Array.from({ length: W * H }, (_, i) => Math.max(...[0, 1, 2].map((k) => Math.abs(a.data[4 * i + k] - b.data[4 * i + k]))));
  return [0, 2, 16].map((limit) => steps.filter((s) => s > limit).length).concat(steps.reduce((m, s) => Math.max(m, s), 0));
};
// The pictures with the depth in the left half, those without it in the right half.
const sheet = new PNG({ width: W * 20, height: H * Math.ceil(cells.length / 10) });
const lines = [];
for (const [i, html] of cells.entries()) {
  const [first, again, without] = [await shot(html), await shot(html), await shot(flat(html))];
  const [bare, bareWithout] = [await shot(backless(html)), await shot(flat(backless(html)))];
  lines.push([i, ...compare(first, again), ...compare(first, without), ...compare(bare, bareWithout)].join("\t"));
  for (const [half, picture] of [first, without].entries()) PNG.bitblt(picture, sheet, 0, 0, W, H, (half * 10 + (i % 10)) * W, Math.floor(i / 10) * H);
}
writeFileSync(`${OUT}/depth-pairs.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/depth-pairs.tsv`, lines.join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cells.length, "cells");
await browser.close();
