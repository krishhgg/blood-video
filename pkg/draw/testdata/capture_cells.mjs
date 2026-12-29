// Records small pages with clips inside each other whose boxes do not lie on whole pixels.
//
//   node pkg/draw/testdata/capture_cells.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It reads cells.tsv and writes
// cells.png with one page in each cell of 20 by 20 px. A line of cells.tsv has a name, the display list that the
// painter made of the page, in the words of capture_layers.mjs, and the page. `frame` is a ring by its outer and
// its inner box, and `fall` a gradient from the upper to the lower end. `pure` behind a `move` was added by
// hand where the element is only scaled. PICTURE is noise-even.png. No page has
// a text.
//
// Layout moves boxes to whole pixels before the painter sees them, and Chromium decides some things before that.
// The pages were picked from 2,304 random ones because they show this.
//
// The stored files are from Linux x86-64.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const FOLDER = "pkg/draw/testdata";
const [SIZE, COLUMNS] = [20, 10];

// As around every composition. Without it, or without its background, Chromium leaves out some drawings at the
// edge of a clip.
const ROOT = `<div style="position:relative;width:${SIZE}px;height:${SIZE}px;overflow:hidden;background:#f6f1e7">`;

const cells = readFileSync(`${FOLDER}/cells.tsv`, "utf8").trimEnd().split("\n").map((line) => line.split("\t"));
const picture = `data:image/png;base64,${readFileSync(`${FOLDER}/noise-even.png`).toString("base64")}`;
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cells.length / COLUMNS) });
const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [i, [, , html]] of cells.entries()) {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  await page.setContent(`<style>body{margin:0;background:#f6f1e7;overflow:hidden}</style>${ROOT}${html.replaceAll("PICTURE", picture)}</div>`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  await page.close();
}
writeFileSync(`${FOLDER}/cells.png`, PNG.sync.write(sheet, { colorType: 2 }));
process.exit();
