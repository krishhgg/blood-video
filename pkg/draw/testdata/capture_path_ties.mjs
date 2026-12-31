// Records on which rows an edge counts that is almost on the limit between two quarters of a pixel.
//
//   node pkg/draw/testdata/capture_path_ties.mjs
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 32, height: 320 }, deviceScaleFactor: 1 });
const lines = [];
// The shape is 0.75 px high on the surface. Its edges lie at 5/8 and 3/8 of a pixel, and then 2^-21 px higher each time.
for (const row of [9, 25, 49, 99, 257]) {
  for (let k = 0; k <= 40; k++) {
    const y = 2 * (row + 0.625 - 4) - k * 2 ** -20;
    const d = `M13 ${y}H3L2 ${y + 0.75}L3 ${y + 1.5}H13Z`;
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style><svg width="12" height="12" viewBox="0 0 24 24" style="position:absolute;left:4px;top:4px;overflow:visible"><path d="${d}"/></svg>`);
    const picture = PNG.sync.read(await page.screenshot());
    const ink = (at) => 255 - picture.data[(at * 32 + 8) * 4];
    lines.push([row, k, y, ink(row), ink(row + 1)].join("\t"));
  }
}
await browser.close();
writeFileSync(`${OUT}/path_ties.tsv`, lines.join("\n") + "\n");
console.log(process.arch, lines.length);
