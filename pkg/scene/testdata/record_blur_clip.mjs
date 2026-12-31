// Records whether `overflow: hidden` cuts the blur of the same element, and that of an element inside, for paint_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_blur_clip.mjs > pkg/scene/testdata/blur-clip.tsv
//
// Expected, and written down before the recording: a filter changes the element after its `overflow` has cut what is in it
// (Filter Effects 1, section 5). So the first blur reaches out of its box, and the second one ends at the box around it.
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const box = "position: absolute; left: 20px; top: 20px; width: 40px; height: 40px";
const inner = '<div style="width: 40px; height: 40px; background-color: #f00"></div>';
const pages = [
  `<div style="${box}; overflow: hidden; background-color: #fff; filter: blur(4px)">${inner}</div>`,
  `<div style="${box}; overflow: hidden"><div style="width: 40px; height: 40px; background-color: #fff; filter: blur(4px)">${inner}</div></div>`,
];
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 80, height: 80 }, deviceScaleFactor: 1 });
for (const html of pages) {
  await page.setContent(`<!doctype html><style>body { margin: 0; background: #000 }</style>${html}`);
  const shot = PNG.sync.read(await page.screenshot());
  // Red along the row 40, and along the row 20, where the box begins.
  const row = (y) => Array.from({ length: 80 }, (_, x) => shot.data[(y * 80 + x) * 4]).join(" ");
  console.log([html, row(20), row(40)].join("\t"));
}
await browser.close();
